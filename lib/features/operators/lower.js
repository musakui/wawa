import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isRef } from '#/refs.js'

import { INVALID } from '#/lower/context.js'
import { lowerCondition, lowerValue } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   ValType
 * } from '#/types.d.ts'
 */

/** The comparison operators, by the instruction name */
const COMPARISONS = new Map([
	[SyntaxKind.EqualsEqualsToken, 'eq'],
	[SyntaxKind.EqualsEqualsEqualsToken, 'eq'],
	[SyntaxKind.ExclamationEqualsToken, 'ne'],
	[SyntaxKind.ExclamationEqualsEqualsToken, 'ne'],
	[SyntaxKind.LessThanToken, 'lt'],
	[SyntaxKind.GreaterThanToken, 'gt'],
	[SyntaxKind.LessThanEqualsToken, 'le'],
	[SyntaxKind.GreaterThanEqualsToken, 'ge'],
])

/**
 * The instruction a comparison operator lowers to on a type, e.g. `i32.lt_s` for `<`
 *
 * @param {string} method
 * @param {string} [type]
 */
function comparisonInstruction(method, type) {
	if (type === 'f32' || type === 'f64') return `${type}.${method}`
	if (type !== 'i32' && type !== 'i64') return
	return method === 'eq' || method === 'ne' ? `${type}.${method}` : `${type}.${method}_s`
}

/**
 * A comparison of two numbers or a `!`, or nothing if `node` is neither
 *
 * They are conditions and not values, because TypeScript types them as `boolean`
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr | undefined}
 */
function lowerOperator(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression

	// `!x` is `eqz`. The operand is itself a condition, so `!(a < b)` works too, and it is `eqz` of
	// the comparison and not the opposite comparison, since `!(x < y)` is not `x >= y` for a NaN
	if (ts.isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) {
		const op = node.operand
		const wide = c.project.typeOf(op) === 'i64'
		const value = wide ? lowerValue(c, op) : lowerCondition(c, op)
		return value.kind === 'invalid'
			? value
			: { kind: 'op', type: ['i32'], op: wide ? 'i64.eqz' : 'i32.eqz', args: [value] }
	}

	if (!ts.isBinaryExpression(node)) return
	// Decided before lowering either side, so an operand is lowered once even when it is left alone.
	const method = COMPARISONS.get(node.operatorToken.kind)
	if (!method) return
	const type = c.project.typeOf(node.left)
	const op = comparisonInstruction(method, type)
	if (!op || type !== c.project.typeOf(node.right)) return
	const left = lowerValue(c, node.left)
	const right = lowerValue(c, node.right)
	if (left.kind === 'invalid') return left
	if (right.kind === 'invalid') return right
	return { kind: 'op', type: ['i32'], op, args: [left, right] }
}

/**
 * The type of an `if` with arms of these types, or nothing if there is none
 *
 * @param {LowerContext} c
 * @param {ValType} a
 * @param {ValType} b
 */
function unify(c, a, b) {
	if (a === b) return a
	if (isRef(a) && isRef(b)) return c.hooks.join(c, a, b)
}

/**
 * `cond ? a : b`, as an expression
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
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
	const type = a && b && unify(c, a, b)
	return type
		? /** @type {Expr} */ ({ kind: 'cond', type: [type], cond, consequent, alternate })
		: c.report(node, `both arms of a conditional must have the same type, got ${a} and ${b}`)
}

/** @type {Feature} */
export const operators = {
	name: 'operators',
	printer,
	hooks: { condition: lowerOperator },
	expressions: [[SyntaxKind.ConditionalExpression, lowerConditional]],
}
