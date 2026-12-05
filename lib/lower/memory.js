import * as ts from '#/ts/adapter.js'
import { DEFAULT_IMPORT_MODULE, memoryName, symbolOf, unsupported } from './context.js'

/**
 * Memory: `Memory.create`, an imported `Memory`, and the options of the instructions that use one.
 *
 * A memory is a module-level const. The instructions name it in their options, and the names are
 * checked once the whole file is lowered, since a memory may be declared below its first use.
 */

/**
 * @import {
 *   CallForm,
 *   Feature,
 *   LowerContext
 * } from '../types'
 */

/** The most pages a 32-bit memory can have */
const MAX_PAGES = 65536

/**
 * The memory an option names, such as `mem` in `{ memory: mem }`. It is checked against the
 * declared memories once the whole file is lowered, since it may be declared further down.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function memoryRef(c, node) {
	const symbol =
		ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) ? symbolOf(c, node) : undefined
	const decl = symbol?.valueDeclaration?.resolve()
	if (!decl || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) {
		c.report(node, 'name a memory declared in this file, e.g. `{ memory: mem }`')
		return
	}
	if (
		decl.getSourceFile().fileName !== c.file.fileName &&
		!decl.getSourceFile().isDeclarationFile
	) {
		unsupported(c, node, 'using memories from other files')
		return
	}
	const name = memoryName(decl)
	c.memoryRefs.push({ name, node })
	return name
}

/**
 * The options literal of an instruction that uses memory: the `{ offset, align }` of an access, as
 * the attributes WAT wants, and the memories it names. Reports what is wrong with it, and returns
 * nothing then.
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 * @param {{ memarg: readonly number[]; memories: readonly string[] }} spec What the instruction
 *   takes
 */
function memOptions(c, arg, { memarg: aligns, memories }) {
	if (!ts.isObjectLiteralExpression(arg)) {
		c.report(arg, 'memory options must be an object literal, e.g. `{ memory: mem }`')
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
			if (memory) named.set(key, memory)
			else ok = false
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
 * The limits in the type argument of `Memory.create<{ min: 1, max: 16 }>()`, or of the
 * `Memory<...>` type of an imported memory. Reports what is wrong with them, and returns nothing
 * then.
 *
 * @param {LowerContext} c
 * @param {ts.Node} at Where to report that the limits are missing
 * @param {ts.TypeNode} [arg]
 */
function memoryLimits(c, at, arg) {
	const type = arg && c.project.checker.getTypeFromTypeNode(arg)
	if (!arg || !type) {
		c.report(at, 'a memory needs its limits, e.g. Memory.create<{ min: 1, max: 16 }>()')
		return
	}

	/** @type {{ min?: number; max?: number }} */
	const limits = {}
	let ok = true
	for (const key of /** @type {const} */ (['min', 'max'])) {
		const value = c.project.numberProperty(type, key)
		if (value === undefined) continue
		if (!Number.isInteger(value)) {
			c.report(arg, `'${key}' must be an integer literal, in pages`)
			ok = false
		} else if (value < 0 || value > MAX_PAGES) {
			c.report(arg, `'${key}' must be between 0 and ${MAX_PAGES} pages`)
			ok = false
		} else {
			limits[key] = value
		}
	}
	// a missing `min` is TypeScript's to report, since the type argument must fit the constraint
	if (limits.min === undefined) return
	if (limits.max !== undefined && limits.max < limits.min) {
		c.report(arg, '`max` cannot be less than `min`')
		return
	}
	return ok ? { min: limits.min, max: limits.max } : undefined
}

/**
 * Whether a type annotation is `Memory<...>`
 *
 * @param {LowerContext} c
 * @param {ts.TypeNode} type
 */
function isMemoryType(c, type) {
	const symbol = c.project.checker.getTypeFromTypeNode(type)?.getSymbol()
	return !!symbol && c.project.isIntrinsic(symbol) && symbol.name === 'Memory'
}

/**
 * A memory: `const mem = Memory.create<{ min: 1, max: 16 }>()`, or an imported one, `declare const
 * mem: Memory<{ min: 1 }>`. It is recorded even when its limits are invalid, so that uses of it do
 * not report again.
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {ts.VariableDeclaration} decl
 * @param {ts.Identifier} name
 * @param {object} how
 * @param {ts.Node} how.at Where to report missing limits
 * @param {ts.TypeNode | undefined} how.limits The type argument with the limits
 * @param {boolean} how.exported
 * @param {{ module: string; field: string }} [how.from] Where an imported memory comes from
 */
function lowerMemory(c, list, decl, name, { at, limits, exported, from }) {
	if (!(list.flags & ts.NodeFlags.Const)) c.report(decl, 'a memory must be declared with `const`')
	c.module.memories.push({
		name: memoryName(decl),
		...(memoryLimits(c, at, limits) ?? { min: 0 }),
		exported: exported ? name.text : undefined,
		from,
		ambient: decl.getSourceFile().isDeclarationFile || undefined,
		node: decl,
	})
}

/** @type {NonNullable<CallForm['global']>} */
function lowerCreated(c, list, decl, name, exported) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	lowerMemory(c, list, decl, name, { at: call, limits: call.typeArguments?.[0], exported })
}

/** @type {Feature['hooks'] & {}} */
const hooks = {
	memoryOptions: memOptions,

	memoryUse(c, call) {
		c.memoryUses.push(call)
	},

	// `declare const mem: Memory<{ min: 1 }>`, which is the only value that can be imported
	declaredConst(c, list, decl, name, exported, namespace) {
		const type = decl.type
		if (!type || !ts.isTypeReferenceNode(type) || !isMemoryType(c, type)) {
			c.report(
				decl,
				namespace
					? 'a declared namespace may only contain function declarations and memories'
					: 'only memories can be declared with `declare const` so far',
			)
		} else if (exported) {
			c.report(decl, 'an imported memory cannot be exported')
		} else {
			lowerMemory(c, list, decl, name, {
				at: type,
				limits: type.typeArguments?.[0],
				exported: false,
				from: { module: namespace ?? DEFAULT_IMPORT_MODULE, field: name.text },
			})
		}
	},

	/**
	 * The checks that need the whole file, and the order WASM wants. The default memory is memory 0,
	 * and the index space puts imports before the memories a module defines.
	 */
	finish(c) {
		const { memories } = c.module
		const hasExplicitMemory = memories.some((m) => !m.ambient)
		const kept = memories.filter(
			(m) =>
				!m.ambient ||
				c.memoryRefs.some((r) => r.name === m.name) ||
				(!hasExplicitMemory && c.memoryUses.length > 0),
		)
		c.module.memories = [...kept.filter((m) => m.from), ...kept.filter((m) => !m.from)]

		if (c.memoryUses.length && !c.module.memories.length) {
			c.report(
				c.memoryUses[0],
				'memory instructions need a memory; declare one with `const mem = Memory.create<{ min: 1 }>()`',
			)
		}
		for (const ref of c.memoryRefs) {
			if (!c.module.memories.some((m) => m.name === ref.name)) {
				c.report(ref.node, `'${ref.node.getText()}' is not a memory declared in this file`)
			}
		}
	},
}

/** @type {Feature} */
export const memory = {
	name: 'memory',
	calls: [
		[
			'Memory.create',
			{
				value: (c, call) => c.report(call, '`Memory.create` must initialize a module-level const'),
				global: lowerCreated,
			},
		],
	],
	hooks,
}
