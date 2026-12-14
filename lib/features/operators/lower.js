import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isNullable, isRef, nonNull } from '#/refs.js'

import { INVALID, op, typeList, sameRef } from '#/lower/context.js'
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
 * The `condition` hook: a `!`, a comparison of two numbers, or a comparison of references
 *
 * They are conditions and not values, because TypeScript types them as `boolean`, and so that its
 * narrowing of what they test is followed. Nothing if `node` is none of these.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerTest(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression
	if (ts.isPrefixUnaryExpression(node)) return lowerNot(c, node)
	if (!ts.isBinaryExpression(node)) return
	return lowerComparison(c, node) ?? lowerRefComparison(c, node)
}

/**
 * `!x` is `eqz`. The operand is itself a condition, so `!(a < b)` works too, and it is `eqz` of the
 * comparison and not the opposite comparison, since `!(x < y)` is not `x >= y` for a NaN
 *
 * @param {LowerContext} c
 * @param {ts.PrefixUnaryExpression} node
 */
function lowerNot(c, node) {
	if (node.operator !== SyntaxKind.ExclamationToken) return
	const oper = node.operand
	const wide = c.project.typeOf(oper) === 'i64'
	const value = wide ? lowerValue(c, oper) : lowerCondition(c, oper)
	return value.kind === 'invalid' ? value : op(['i32'], wide ? 'i64.eqz' : 'i32.eqz', [value])
}

/**
 * A comparison of two numbers of the same type, or nothing if it is not one
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 */
function lowerComparison(c, node) {
	// Decided before lowering either side, so an operand is lowered once even when it is left alone.
	const method = COMPARISONS.get(node.operatorToken.kind)
	if (!method) return
	const type = c.project.typeOf(node.left)
	const oper = comparisonInstruction(method, type)
	if (!oper || type !== c.project.typeOf(node.right)) return
	const left = lowerValue(c, node.left)
	const right = lowerValue(c, node.right)
	if (left.kind === 'invalid') return left
	if (right.kind === 'invalid') return right
	return op(['i32'], oper, [left, right])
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
	const then_e = lowerValue(c, node.whenTrue)
	const else_e = lowerValue(c, node.whenFalse)
	if (cond.kind === 'invalid' || then_e.kind === 'invalid' || else_e.kind === 'invalid') {
		return INVALID
	}
	const [a] = then_e.type
	const [b] = else_e.type
	const type = a && b && unify(c, a, b)
	return type
		? /** @type {Expr} */ ({ kind: 'cond', type: [type], cond, then_e, else_e })
		: c.report(node, `both arms of a conditional must have the same type, got ${a} and ${b}`)
}

/**
 * `a === b` and `a !== b` on two references. Either may be nullable
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 * @param {boolean} negate
 */
function lowerRefEquality(c, node, negate) {
	if (!c.project.refOfNode(node.left) || !c.project.refOfNode(node.right)) return
	const same = sameRef(c, node, lowerValue(c, node.left), lowerValue(c, node.right))
	if (same.kind === 'invalid') return same
	return negate ? op(['i32'], 'i32.eqz', [same]) : /** @type {Expr} */ (same)
}

/**
 * `x === null` and `x !== null`, and `a === b` of two references: the comparisons a reference has
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 */
function lowerRefComparison(c, node) {
	const { kind } = node.operatorToken
	const negate =
		kind === SyntaxKind.ExclamationEqualsEqualsToken || kind === SyntaxKind.ExclamationEqualsToken
	if (
		!negate &&
		kind !== SyntaxKind.EqualsEqualsToken &&
		kind !== SyntaxKind.EqualsEqualsEqualsToken
	)
		return
	const leftNull = node.left.kind === SyntaxKind.NullKeyword
	const rightNull = node.right.kind === SyntaxKind.NullKeyword
	if (leftNull === rightNull) return leftNull ? undefined : lowerRefEquality(c, node, negate)

	const subject = lowerValue(c, leftNull ? node.right : node.left)
	if (subject.kind === 'invalid') return subject
	if (!isRef(subject.type[0])) {
		return c.report(node, 'only a ref can be compared with `null`')
	}

	const isNull = op(['i32'], 'ref.is_null', [subject])
	return negate ? op(['i32'], 'i32.eqz', [isNull]) : isNull
}

/** @type {Feature} */
export const operators = {
	name: 'operators',
	printer,
	expressions: [[SyntaxKind.ConditionalExpression, lowerConditional]],
	hooks: {
		condition: lowerTest,
		narrow(c, node, e) {
			const [declared] = e.type
			const [type] = typeList(c.project.typeOf(node))
			if (!isRef(declared) || !isRef(type) || isNullable(type) || !isNullable(declared)) return
			if (nonNull(declared) === type) return op([type], 'ref.as_non_null', [e])
		},
		commonType(c, types) {
			/** @type {ValType | undefined} */
			let joined
			for (const t of types) {
				if (!isRef(t)) return
				joined = joined ? c.hooks.join(c, joined, t) : t
				if (!joined) return
			}
			return joined
		},
	},
}
