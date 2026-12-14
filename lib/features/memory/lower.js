import * as ts from '#/ts/adapter.js'
import { wasmName } from '#/names.js'

import {
	DEFAULT_IMPORT_MODULE,
	callKey,
	importSource,
	misuse,
	otherFile,
	parseLimits,
	stateOf,
	symbolOf,
	variableDecl,
} from '#/lower/context.js'
import { ownVariables } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Feature,
 *   LowerContext,
 *   OwnedVariables
 * } from '#/types.d.ts'
 */

/** The most pages a 32-bit memory can have */
const MAX_PAGES = 65536

/**
 * What memory keeps while it lowers a file
 *
 * @param {LowerContext} c
 */
const used = (c) =>
	stateOf(c, memory, () => ({
		/** Memory instructions seen, so a missing memory is reported once the whole file is lowered */
		uses: /** @type {ts.Node[]} */ ([]),
		/** Memories named in instruction options, to check against the declared ones at the end */
		refs: /** @type {{ name: string; node: ts.Node }[]} */ ([]),
	}))

/**
 * What a memory is called in WAT
 *
 * @param {ts.VariableDeclaration} decl
 */
const memoryName = (decl) => wasmName(ts.isIdentifier(decl.name) ? decl.name.text : '')

/**
 * The memory an option names, such as `mem` in `{ memory: mem }`.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function memoryRef(c, node) {
	const symbol =
		ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) ? symbolOf(c, node) : undefined
	const decl = variableDecl(symbol)
	if (!decl) {
		c.report(node, 'name a memory declared in this file')
		return
	}
	if (otherFile(c, decl, node, 'memories')) return
	const name = memoryName(decl)
	used(c).refs.push({ name, node })
	return name
}

/**
 * The options literal of an instruction that uses memory.
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 * @param {{ memarg: readonly number[]; memories: readonly string[] }} spec
 */
function memOptions(c, arg, { memarg: aligns, memories }) {
	if (!ts.isObjectLiteralExpression(arg)) {
		c.report(arg, 'memory options must be an object literal')
		return
	}
	const allowed = [...(aligns.length ? ['offset', 'align'] : []), ...memories]

	/** @type {Map<string, number>} */
	const numbers = new Map()
	/** @type {Map<string, string>} */
	const named = new Map()
	let ok = true
	for (const prop of arg.properties) {
		if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) {
			c.report(prop, 'write each memory option as `name: value`')
			ok = false
			continue
		}
		// TypeScript reports a name that is not an option, and one given twice
		const key = prop.name.text
		if (!allowed.includes(key) || numbers.has(key) || named.has(key)) {
			ok = false
			continue
		}
		const value = prop.initializer
		if (memories.includes(key)) {
			const memory = memoryRef(c, value)
			if (memory) {
				named.set(key, memory)
			} else {
				ok = false
			}
			continue
		}
		const number = c.project.numberLiteralOf(value)
		if (number === undefined || !Number.isInteger(number)) {
			c.report(prop, `'${key}' is encoded in the instruction, so it must be an integer literal`)
			ok = false
		} else if (key === 'offset' && (number < 0 || number > 2 ** 32 - 1)) {
			c.report(prop, `offset ${number} is out of range for a 32-bit memory`)
			ok = false
		} else if (key === 'align' && !aligns.includes(number)) {
			// TypeScript reports an alignment the instruction does not allow
			ok = false
		} else {
			numbers.set(key, number)
		}
	}
	if (!ok) return

	/** @type {string[]} */
	const attrs = []
	for (const key of ['offset', 'align']) {
		const value = numbers.get(key)
		if (value !== undefined) attrs.push(`${key}=${value}`)
	}
	// an option left out is the first memory, which is index 0
	const mem = named.size ? memories.map((key) => named.get(key) ?? '0') : []
	return { attrs, mem }
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} at Where to report that the limits are missing
 * @param {ts.TypeNode} [arg]
 */
const memoryLimits = (c, at, arg) =>
	parseLimits(c, at, arg, { most: MAX_PAGES, unit: 'pages', what: 'a memory' })

/**
 * `Memory.import<L>(module, field)` as a statement, an import with no name.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerImportStatement(c, node) {
	if (!ts.isExpressionStatement(node)) return false
	const call = node.expression
	if (!ts.isCallExpression(call) || callKey(c, call) !== 'Memory.import') return false
	const from = importSource(c, call)
	if (!from) return
	;(c.module.memories ??= []).push({
		name: wasmName(`${from.module}.${from.field}`),
		...(memoryLimits(c, call, call.typeArguments?.[0]) ?? { min: 0 }),
		from,
		node: call,
	})
}

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {ts.VariableDeclaration} decl
 */
function getCall(c, list, decl) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	if (!(list.flags & ts.NodeFlags.Const)) c.report(decl, 'a memory must be declared with `const`')
	return call
}

/** @type {OwnedVariables} */
const variables = {
	'Memory.create'(c, list, decl, name, exported) {
		const call = getCall(c, list, decl)
		if (!call) return
		;(c.module.memories ??= []).push({
			name: memoryName(decl),
			...(memoryLimits(c, call, call.typeArguments?.[0]) ?? { min: 0 }),
			exported: exported ? name.text : undefined,
			node: decl,
		})
	},
	'Memory.import'(c, list, decl, name, exported) {
		const call = getCall(c, list, decl)
		if (!call) return
		if (exported) c.report(decl, 'an imported memory cannot be exported')
		;(c.module.memories ??= []).push({
			name: memoryName(decl),
			...(memoryLimits(c, call, call.typeArguments?.[0]) ?? { min: 0 }),
			from: importSource(c, call, name.text) ?? {
				module: DEFAULT_IMPORT_MODULE,
				field: name.text,
			},
			node: decl,
		})
	},
}

/** @type {Feature} */
export const memory = {
	name: 'memory',
	printer,
	declarations: [
		[ts.SyntaxKind.ExpressionStatement, lowerImportStatement],
		[ts.SyntaxKind.VariableStatement, (c, node) => ownVariables(c, node, variables)],
	],
	calls: [
		['Memory.create', { value: misuse('`Memory.create` must initialize a module-level const') }],
		['Memory.import', { value: misuse('`Memory.import` must initialize a module-level const') }],
	],
	args: {
		memory: {
			declared: {
				MemArg([aligns = []]) {
					if (!aligns.length || aligns.some((v) => !Number.isInteger(v) || v < 1)) {
						throw new Error('intrinsics: a `MemArg` needs the alignments it allows')
					}
					return { memarg: aligns, memories: ['memory'] }
				},
				MemRef: () => ({ memarg: [], memories: ['memory'] }),
				MemCopy: () => ({ memarg: [], memories: ['dest', 'source'] }),
			},
			// an instruction on a memory needs one even where it takes no options
			groups: ['memory'],
			parse: memOptions,
			use(c, call) {
				used(c).uses.push(call)
			},
		},
	},
	hooks: {
		/** Put the imported memories first, so the default one (index 0) is the first import */
		finish(c) {
			const { memories = [] } = c.module
			const { uses, refs } = used(c)
			c.module.memories = [...memories.filter((m) => m.from), ...memories.filter((m) => !m.from)]

			if (uses.length && !memories.length) {
				c.report(uses[0], 'memory instructions need a memory')
			}
			const kept = new Set(memories.map((m) => m.name))
			for (const ref of refs) {
				if (!kept.has(ref.name)) {
					c.report(ref.node, `'${ref.node.getText()}' is not a memory declared in this file`)
				}
			}
		},
	},
}
