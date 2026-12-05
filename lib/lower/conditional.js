import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isNullable, isRef, nonNull } from '#/names.js'
import { INVALID } from './context.js'
import { lowerCondition, lowerValue } from './core.js'

/**
 * The conditional operator: `cond ? a : b`, which is an `if` that has a value.
 *
 * The condition is read as the condition of an `if`, so a comparison works. Both arms must have the
 * same WASM type, except that a reference may be non-null in one arm and nullable in the other,
 * which makes the result nullable. A tuple, or a call with no value, is not a value, so it cannot
 * be an arm.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   ValType
 * } from '../types'
 */

/**
 * The type of an `if` with arms of these types, or nothing if there is none
 *
 * @param {ValType} a
 * @param {ValType} b
 * @returns {ValType | undefined}
 */
function unify(a, b) {
	if (a === b) return a
	if (isRef(a) && isRef(b) && nonNull(a) === nonNull(b)) return isNullable(a) ? a : b
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
function lowerConditional(c, node) {
	if (!ts.isConditionalExpression(node)) return INVALID
	// all three are lowered, so that one run reports every problem
	const cond = lowerCondition(c, node.condition)
	const consequent = lowerValue(c, node.whenTrue)
	const alternate = lowerValue(c, node.whenFalse)
	if (cond.kind === 'invalid' || consequent.kind === 'invalid' || alternate.kind === 'invalid') {
		return INVALID
	}
	const [a] = consequent.type
	const [b] = alternate.type
	const type = a && b && unify(a, b)
	if (!type) {
		return c.report(node, `both arms of a conditional must have the same type, got ${a} and ${b}`)
	}
	return { kind: 'if', type: [type], cond, consequent, alternate }
}

/** @type {Feature} */
export const conditional = {
	name: 'conditional',
	expressions: [[SyntaxKind.ConditionalExpression, lowerConditional]],
}
