import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isNullable, isRef, nonNull } from '#/refs.js'

import { typeList, sameRef } from '#/lower/context.js'
import { lowerValue } from '#/lower/core.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * `a === b` and `a !== b` on two references. Either may be nullable
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 * @param {boolean} negate
 * @returns {Expr | undefined}
 */
function lowerRefEquality(c, node, negate) {
	if (!c.project.refOfNode(node.left) || !c.project.refOfNode(node.right)) return
	const same = sameRef(c, node, lowerValue(c, node.left), lowerValue(c, node.right))
	if (same.kind === 'invalid') return same
	return negate ? { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [same] } : same
}

/**
 * `x === null` and `x !== null`, and `a === b` of two references: the comparisons a reference has.
 * They are conditions and not values, so that TypeScript's narrowing of `x` follows them.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr | undefined}
 */
function lowerRefCondition(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression
	if (!ts.isBinaryExpression(node)) return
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

	/** @type {Expr} */
	const isNull = { kind: 'op', type: ['i32'], op: 'ref.is_null', args: [subject] }
	return negate ? { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [isNull] } : isNull
}

/** @type {Feature} */
export const narrowing = {
	name: 'narrowing',
	requires: ['structs'],
	hooks: {
		condition: lowerRefCondition,
		narrow(c, node, e) {
			const [declared] = e.type
			const [type] = typeList(c.project.typeOf(node))
			if (!isRef(declared) || !isRef(type) || isNullable(type) || !isNullable(declared)) return
			// a narrowing to a subtype as well is not this one's
			if (nonNull(declared) !== type) return
			return /** @type {Expr} */ ({ kind: 'op', type: [type], op: 'ref.as_non_null', args: [e] })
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
