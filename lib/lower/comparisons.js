import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { comparisonInstruction } from './context.js'
import { lowerCondition, lowerValue } from './core.js'

/**
 * Comparison operators (`<`, `<=`, `>`, `>=`, `==`, `===`, `!=`, `!==`) and `!` as the condition of
 * an `if`, `while` or `for`.
 *
 * TypeScript types a comparison as `boolean`, which is not a WASM type, so a comparison cannot be a
 * value: it is only read where the condition of a statement is. To keep the result, call the
 * intrinsic (`i32.lt_s(a, b)`). Ordering is signed for integers, since `i32` and `i64` have no
 * unsigned form. For an unsigned comparison, call `i32.lt_u(a, b)`.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext
 * } from '../types'
 */

/**
 * `!x`, which is `eqz`. The operand is itself a condition, so `!(a < b)` works too. It is not
 * rewritten to `a >= b`, which differs for a float that is NaN.
 *
 * @param {LowerContext} c
 * @param {ts.PrefixUnaryExpression} node
 * @returns {Expr}
 */
function lowerNot(c, node) {
	const { operand } = node
	if (c.project.typeOf(operand) === 'i64') {
		const value = lowerValue(c, operand)
		return value.kind === 'invalid'
			? value
			: { kind: 'op', type: ['i32'], op: 'i64.eqz', args: [value] }
	}
	const value = lowerCondition(c, operand)
	return value.kind === 'invalid'
		? value
		: { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [value] }
}

/**
 * A comparison of two numbers or a `!`, or nothing if `node` is neither
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr | undefined}
 */
function lowerComparison(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression
	if (ts.isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) {
		return lowerNot(c, node)
	}
	if (!ts.isBinaryExpression(node)) return
	// Decided before lowering either side, so an operand is lowered once even when it is left alone.
	// TypeScript already rejects two different types. A reference or `v128` has an intrinsic instead.
	const type = c.project.typeOf(node.left)
	const op = comparisonInstruction(node.operatorToken.kind, type)
	if (!op || type !== c.project.typeOf(node.right)) return
	const left = lowerValue(c, node.left)
	const right = lowerValue(c, node.right)
	if (left.kind === 'invalid') return left
	if (right.kind === 'invalid') return right
	return { kind: 'op', type: ['i32'], op, args: [left, right] }
}

/** @type {Feature} */
export const comparisons = {
	name: 'comparisons',
	hooks: { condition: lowerComparison },
}
