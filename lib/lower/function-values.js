import { ENV } from '#/names.js'
import { INVALID, funcName, sigOf, takeName, typeList } from './context.js'
import { lowerAll, lowerValue } from './core.js'

/**
 * Function values: a function used as a value, and a call of one. A value is a closure struct that
 * holds the code and an environment for it to work with.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   FuncSig,
 *   LowerContext,
 *   Param
 * } from '../types'
 */
/** @import {FunctionDeclaration} from '../ts/adapter' */

/**
 * The environment of a closure that captured nothing: its code ignores it
 *
 * @returns {Expr}
 */
export const noEnv = () => ({ kind: 'null', type: [ENV], struct: 'struct' })

/**
 * The value of a function: its code, and the environment that code was made to work with
 *
 * @param {LowerContext} c
 * @param {FuncSig} sig
 * @param {string} code The name of a function of type `sig.name`
 * @param {Expr} env
 * @returns {Expr}
 */
export function closureValue(c, sig, code, env) {
	// `ref.func` is only valid for a function that is declared as referenced
	if (!c.module.refFuncs.includes(code)) c.module.refFuncs.push(code)
	return {
		kind: 'struct.new',
		type: [sig.ref],
		struct: sig.closure,
		args: [{ kind: 'ref.func', type: [sig.name], func: code }, env],
	}
}

/**
 * A plain function as a value. Its code takes an environment first, so it is wrapped in a function
 * that takes one and ignores it.
 *
 * @param {LowerContext} c
 * @param {FunctionDeclaration} decl
 * @param {FuncSig} sig
 */
function thunkFor(c, decl, sig) {
	const target = funcName(decl)
	let name = c.thunks.get(target)
	if (name) return name

	name = `${target}$clo`
	c.thunks.set(target, name)
	/** @type {Param[]} */
	const params = [
		{ name: '$env', type: ENV },
		...sig.params.map((type, i) => ({ name: `$a${i}`, type })),
	]
	/** @type {Expr} */
	const call = {
		kind: 'call',
		type: typeList(sig.result),
		func: target,
		args: params.slice(1).map((p) => ({ kind: 'local', type: [p.type], name: p.name })),
	}
	c.module.funcs.push({
		name,
		params,
		results: typeList(sig.result),
		locals: [],
		type: sig.name,
		body: [sig.result === 'void' ? { kind: 'expr', expr: call } : { kind: 'return', value: call }],
	})
	return name
}

/** @type {Feature} */
export const functionValues = {
	name: 'functionValues',
	hooks: {
		functionValue(c, decl, node) {
			const sig = sigOf(c, c.project.typeOf(node))
			if (!sig) {
				return c.report(
					node,
					`'${node.getText()}' cannot be used as a value, since its type is not a WASM function type`,
				)
			}
			return closureValue(c, sig, thunkFor(c, decl, sig), noEnv())
		},

		// a function value: a parameter, a local, a field, or the result of a call
		indirectCall(c, node) {
			const callee = node.expression
			const sig = sigOf(c, c.project.typeOf(callee))
			if (!sig || !c.fn) return

			const value = lowerValue(c, callee)
			const args = lowerAll(c, node.arguments)
			if (value.kind === 'invalid' || !args) return INVALID

			// a value that is not already in a local is kept in one, since the call needs it twice
			/** @type {string | undefined} */
			let temp
			if (value.kind !== 'local') {
				const local = takeName(c.fn, 'clo', sig.ref)
				c.fn.locals.push(local)
				temp = local.name
			}
			return {
				kind: 'call_ref',
				type: typeList(sig.result),
				sig: sig.name,
				closure: sig.closure,
				callee: value,
				args,
				temp,
			}
		},
	},
}
