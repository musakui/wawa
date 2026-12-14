import * as ts from '#/ts/adapter.js'
import { wasmName } from '#/names.js'

import {
	INVALID,
	callKey,
	constant,
	constantOf,
	fitsSegment,
	misuse,
	otherFile,
	parseArg,
	stateOf,
	symbolOf,
	useArg,
	variableDecl,
} from '#/lower/context.js'
import { lowerExpr, ownVariables } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   OwnedVariables
 * } from '#/types.d.ts'
 */

const PAGE = 65536

/**
 * What is read from a `Data.active` or `Data.passive` call, once.
 *
 * @typedef {object} Parsed
 * @property {number} [offset] Where it is in the memory, for an active segment
 * @property {string} [memory] The memory it names, for an active segment
 * @property {Uint8Array} bytes What it holds
 */

const notHere = misuse(
	'`Data.active` is only valid as a statement or the initializer of a module-level `const`',
)
const PASSIVE_NOT_HERE = '`Data.passive` must initialize a module-level `const`'
const passiveNotHere = misuse(PASSIVE_NOT_HERE)

/** @param {LowerContext} c */
const parsedCalls = (c) =>
	stateOf(c, data, () => /** @type {Map<ts.Node, Parsed | undefined>} */ (new Map()))

/**
 * The offset, which is `i32.const(n)` with a literal that is not negative
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 */
function offsetOf(c, arg) {
	if (!ts.isCallExpression(arg) || callKey(c, arg) !== 'i32.const') {
		c.report(arg, 'the offset must be an `i32.const(...)` literal')
		return
	}
	const e = lowerExpr(c, arg)
	const value = constantOf(e)
	if (typeof value !== 'number') return
	if (value < 0) {
		c.report(arg, 'the offset cannot be negative')
		return
	}
	return value
}

/**
 * The bytes: a string, as UTF-8, or an array of byte literals
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 */
function bytesOf(c, arg) {
	if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
		return new TextEncoder().encode(arg.text)
	}
	if (!ts.isArrayLiteralExpression(arg)) {
		c.report(arg, 'the bytes must be a string literal or an array of byte literals')
		return
	}
	const bytes = []
	let ok = true
	for (const element of arg.elements) {
		const value = ts.isNumericLiteral(element) ? c.project.numberLiteralOf(element) : undefined
		if (value === undefined || !Number.isInteger(value) || value < 0 || value > 255) {
			c.report(element, 'a byte must be an integer literal from 0 to 255')
			ok = false
		} else {
			bytes.push(value)
		}
	}
	return ok ? Uint8Array.from(bytes) : undefined
}

/**
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
function parse(c, call) {
	const cache = parsedCalls(c)
	if (cache.has(call)) return cache.get(call)
	const parsed = read(c, call)
	cache.set(call, parsed)
	return parsed
}

/**
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 * @returns {Parsed | undefined}
 */
function read(c, call) {
	if (callKey(c, call) === 'Data.passive') {
		const [bytesArg] = call.arguments
		// TypeScript reports a missing argument
		const bytes = bytesArg && bytesOf(c, bytesArg)
		return bytes && { bytes }
	}
	const [offsetArg, bytesArg, options] = call.arguments
	if (!offsetArg || !bytesArg) return
	const offset = offsetOf(c, offsetArg)
	const bytes = bytesOf(c, bytesArg)
	useArg(c, 'memory', call)
	const opts = options && parseArg(c, 'memory', options, { memarg: [], memories: ['memory'] })
	if (offset === undefined || !bytes || (options && !opts)) return
	return { offset, bytes, memory: opts?.mem?.[0] }
}

/**
 * The segment a name is declared as
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function handleOf(c, node) {
	if (!ts.isIdentifier(node)) return
	const decl = variableDecl(symbolOf(c, node))
	const call = decl?.initializer
	if (!decl || !call || !ts.isCallExpression(call)) return
	const key = callKey(c, call)
	if (key !== 'Data.active' && key !== 'Data.passive') return
	return { decl, call, passive: key === 'Data.passive' }
}

/**
 * A segment declared with a `const`, which is what names it
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {ts.VariableDeclaration} decl
 * @param {ts.Identifier} name
 * @param {boolean} exported
 * @param {boolean} passive
 */
function lowerHandle(c, list, decl, name, exported, passive) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	if (!(list.flags & ts.NodeFlags.Const))
		c.report(decl, 'a data segment must be declared with `const`')
	if (exported) c.report(decl, 'a data segment cannot be exported')
	const parsed = parse(c, call)
	if (!parsed) return
	;(c.module.data ??= []).push({
		name: wasmName(name.text),
		passive: passive || undefined,
		memory: parsed.memory,
		offset: parsed.offset,
		bytes: parsed.bytes,
		node: call,
	})
}

/** @type {OwnedVariables} */
const variables = {
	'Data.active': (c, list, decl, name, exported) =>
		lowerHandle(c, list, decl, name, exported, false),
	'Data.passive': (c, list, decl, name, exported) =>
		lowerHandle(c, list, decl, name, exported, true),
}

/**
 * `Data.active(...)` as a statement
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerDataStatement(c, node) {
	if (!ts.isExpressionStatement(node)) return false
	const call = node.expression
	if (!ts.isCallExpression(call)) return false
	const key = callKey(c, call)
	// a segment nothing could name has no use
	if (key === 'Data.passive') {
		c.report(call, PASSIVE_NOT_HERE)
		return
	}
	if (key !== 'Data.active') return false

	const parsed = parse(c, call)
	if (!parsed) return
	;(c.module.data ??= []).push({
		memory: parsed.memory,
		offset: parsed.offset,
		bytes: parsed.bytes,
		node: call,
	})
}

/**
 * Whether an expression names a data segment
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export const isSegment = (c, node) => handleOf(c, node) !== undefined

/**
 * The number of bytes of a segment, or where an active one starts. Both are constants.
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 * @param {'length' | 'offset'} what
 */
export function segmentQuery(c, arg, what) {
	const handle = handleOf(c, arg)
	if (!handle) return c.report(arg, 'name a declared segment')
	if (otherFile(c, handle.decl, arg, 'data segments')) return INVALID
	const parsed = parse(c, handle.call)
	const value = what === 'length' ? parsed?.bytes.length : parsed?.offset
	return value === undefined ? INVALID : /** @type {Expr} */ (constant('i32', value))
}

/**
 * `Data.length(segment)` and `Data.offset(segment)`
 *
 * @param {'length' | 'offset'} what
 * @returns {(c: LowerContext, node: ts.CallExpression) => Expr}
 */
const lowerSegmentQuery = (what) => (c, node) => {
	// the number of arguments is TypeScript's to report
	return node.arguments.length === 1 ? segmentQuery(c, node.arguments[0], what) : INVALID
}

/** @type {Feature} */
export const data = {
	name: 'data',
	printer,
	requires: ['memory'],
	declarations: [
		[ts.SyntaxKind.ExpressionStatement, lowerDataStatement],
		[ts.SyntaxKind.VariableStatement, (c, node) => ownVariables(c, node, variables)],
	],
	calls: [
		['Data.active', { value: notHere, effect: notHere }],
		['Data.passive', { value: passiveNotHere, effect: passiveNotHere }],
		['Data.length', { value: lowerSegmentQuery('length'), constant: true }],
		['Data.offset', { value: lowerSegmentQuery('offset'), constant: true }],
	],
	args: {
		segment: {
			// a parameter that names a passive segment, written as the name of its `const`
			declared: { PassiveData: () => ({}) },
			check(c, call, segment, values) {
				if (values.length < 2) return true
				const [offset, length] = values.slice(-2)
				return fitsSegment(c, call, segment, offset, length)
			},
			parse(c, node) {
				const handle = handleOf(c, node)
				if (!handle) {
					c.report(node, 'name a segment declared with `Data.passive`')
					return
				}
				if (otherFile(c, handle.decl, node, 'data segments')) return
				if (!handle.passive) {
					c.report(node, 'an active segment is copied on init')
					return
				}
				const parsed = parse(c, handle.call)
				if (!parsed) return
				const name = wasmName(handle.decl.name.text)
				return { name, names: [name], length: parsed.bytes.length }
			},
		},
	},
	hooks: {
		reference(c, node) {
			if (!handleOf(c, node)) return
			return c.report(node, 'a data segment cannot be used as a value')
		},

		/** Whether each segment fits the pages its memory starts with and keeps off the others. */
		finish(c) {
			const { memories = [] } = c.module

			/** @type {Map<string, { start: number; end: number }[]>} */
			const placed = new Map()
			for (const segment of c.module.data ?? []) {
				if (segment.passive || segment.offset === undefined) continue
				const target = segment.memory
					? memories.find((m) => m.name === segment.memory)
					: memories[0]
				// a missing memory is reported by the memory feature
				if (!target || !segment.node) continue
				const start = segment.offset
				const end = start + segment.bytes.length
				if (end > target.min * PAGE) {
					c.report(
						segment.node,
						`the data ends at byte ${end}, past the ${target.min} page(s) the memory starts with`,
					)
				}
				const before = placed.get(target.name) ?? []
				if (before.some((p) => start < p.end && p.start < end)) {
					c.report(segment.node, 'the data overlaps an earlier segment')
				}
				before.push({ start, end })
				placed.set(target.name, before)
			}
		},

		field(c, node) {
			const obj = node.expression
			const name = node.name.text
			if ((name === 'length' || name === 'offset') && isSegment(c, obj)) {
				return segmentQuery(c, obj, name)
			}
		},
	},
}
