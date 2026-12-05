import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { namespaces } from '#/intrinsics.js'
import { comparisonInstruction } from './context.js'

/**
 * @import {
 *   Expr,
 *   LowerContext
 * } from '../types'
 */

/**
 * Arithmetic operators map to the intrinsic method that does the same thing. The comparisons are in
 * `comparisonInstruction`, which `comparisons.js` shares.
 *
 * @type {Map<SyntaxKind, string>}
 */
const ARITHMETIC_METHODS = new Map([
	[SyntaxKind.PlusToken, 'add'],
	[SyntaxKind.PlusEqualsToken, 'add'],
	[SyntaxKind.MinusToken, 'sub'],
	[SyntaxKind.MinusEqualsToken, 'sub'],
	[SyntaxKind.AsteriskToken, 'mul'],
	[SyntaxKind.AsteriskEqualsToken, 'mul'],
])

/**
 * Report a binary operator, which the language does not have, and say which intrinsic to use
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 * @returns {Expr}
 */
export function reportOperator(c, node) {
	const { kind } = node.operatorToken
	const method = ARITHMETIC_METHODS.get(kind)
	const type = c.project.typeOf(node.left) ?? 'i32'
	const ns = namespaces.find((n) => n === type)
	const known = method && ns && method in c.project.instructions[ns]
	const op = comparisonInstruction(kind, type) ?? (known ? `${type}.${method}` : undefined)
	const hint = op ? `; use ${op}(a, b)` : '; use an intrinsic'
	return c.report(node, `unsupported operator '${ts.tokenToString(kind)}'${hint}`)
}
