import { isRef } from '#/refs.js'

import { INVALID, funcName, heapNameIn, op, showType, sigOf, stateOf } from '#/lower/context.js'
import { lowerAll, lowerValue } from '#/lower/core.js'

import { printer } from './print.js'

/** @import {Expression} from '#/ts/adapter.js' */
/**
 * @import {
 *   Feature,
 *   FuncSig,
 *   LowerContext,
 *   ValOrVoid
 * } from '#/types.d.ts'
 */

/**
 * The functions used as values, by WAT name, and the function type each is declared as
 *
 * @param {LowerContext} c
 */
const declaredAs = (c) =>
	stateOf(c, functionValues, () => /** @type {Map<string, FuncSig>} */ (new Map()))

/**
 * Define a function type in the module, and the ones it is made of
 *
 * @param {LowerContext} c
 * @param {ValOrVoid} [type]
 */
function useType(c, type) {
	const sig = sigOf(c, type)
	if (!sig || c.module.sigs?.includes(sig)) return
	;(c.module.sigs ??= []).push(sig)
	for (const t of [...sig.params, ...sig.results]) useType(c, t)
}

/** What the IR calls the places that hold a type, or a list of them */
const TYPE_KEYS = new Set(['type', 'types', 'params', 'results', 'elem'])

/**
 * Every type that the module holds, wherever a feature keeps it.
 *
 * @param {unknown} x
 * @param {Set<unknown>} [seen]
 * @yields {ValOrVoid}
 * @returns {Generator<ValOrVoid>}
 */
function* heldTypes(x, seen = new Set()) {
	if (!x || typeof x !== 'object' || seen.has(x)) return
	const proto = Object.getPrototypeOf(x)
	if (proto !== Object.prototype && proto !== Array.prototype) return
	seen.add(x)
	for (const [key, value] of Object.entries(x)) {
		if (key === 'sigs' || key === 'node') continue
		if (!Array.isArray(x) && TYPE_KEYS.has(key)) {
			for (const t of Array.isArray(value) ? value : [value]) {
				if (typeof t === 'string') yield /** @type {ValOrVoid} */ (t)
			}
		}
		yield* heldTypes(value, seen)
	}
}

/** @type {Feature} */
export const functionValues = {
	name: 'function-values',
	printer,
	hooks: {
		functionValue(c, decl, node) {
			const sig = sigOf(c, c.project.typeOf(node))
			if (!sig) return c.report(node, `'${node.getText()}' cannot be used as a value`)

			useType(c, sig.id)
			const func = funcName(decl)
			declaredAs(c).set(func, sig)
			// `ref.func` is only valid for a function that is declared as referenced
			if (!c.module.refFuncs?.includes(func)) {
				;(c.module.refFuncs ??= []).push(func)
			}
			return op([sig.id], 'ref.func', [], [func])
		},

		// a function value: a parameter, a local, a field, or the result of a call
		indirectCall(c, node) {
			const callee = node.expression
			const sig = sigOf(c, c.project.typeOf(callee))
			if (!sig) return

			const value = lowerValue(c, callee)
			const args = lowerAll(c, node.arguments)
			if (value.kind === 'invalid' || !args) return INVALID

			useType(c, sig.id)
			// the value is the last operand, so it is evaluated after the arguments
			return op(sig.results, 'call_ref', [...args, value], [heapNameIn(c, sig.id)])
		},

		// TypeScript lets a function with a narrower result stand in for one with a wider one,
		// but in WASM they are different types
		value(c, node, e) {
			const [actual] = e.type
			if (!sigOf(c, actual)) return
			const context = c.project.checker.getContextualType(/** @type {Expression} */ (node))
			const expected = context && c.project.wasmTypeOf(context)
			if (!isRef(expected) || expected === actual) return e
			return c.report(
				node,
				`type mismatch (${showType(c, actual)}, expected ${showType(c, expected)})`,
			)
		},

		finish(c) {
			for (const type of heldTypes(c.module)) useType(c, type)
			// a function in the group of types is only the type it is declared as, so it says which
			for (const f of [...c.module.funcs, ...(c.module.imports ?? [])]) {
				const sig = declaredAs(c).get(f.name)
				if (sig) f.type = heapNameIn(c, sig.id)
			}
		},
	},
}
