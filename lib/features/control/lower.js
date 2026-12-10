import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'

import {
	lowerBlock,
	lowerCondition,
	lowerEffect,
	lowerStatement,
	lowerVariables,
} from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Feature,
 *   LowerContext,
 *   Stmt
 * } from '#/types.d.ts'
 */

/**
 * @param {LowerContext} c
 * @param {ts.Node} body
 * @param {Stmt[]} out
 * @param {{ cond?: ts.Expression; update?: ts.Expression; names?: string[] }} parts
 */
function lowerLoop(c, body, out, { cond, update, names = [] }) {
	const fn = c.fn
	if (!fn) return
	const n = fn.labels++
	const label = { brk: `$brk${n}`, loop: `$loop${n}`, cont: `$cont${n}`, names }

	/** @type {Stmt[]} */
	const loopBody = []
	if (cond) {
		const test = lowerCondition(c, cond)
		if (test.kind !== 'invalid') {
			loopBody.push({
				kind: 'br',
				label: label.brk,
				cond: { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [test] },
			})
		}
	}

	fn.loops.push(label)
	const inner = lowerBlock(c, body)
	fn.loops.pop()
	loopBody.push({ kind: 'block', label: label.cont, body: inner })

	if (update) lowerEffect(c, update, loopBody)
	loopBody.push({ kind: 'br', label: label.loop })
	out.push({
		kind: 'block',
		label: label.brk,
		body: [{ kind: 'loop', label: label.loop, body: loopBody }],
	})
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 * @param {string[]} [names] The labels the loop has
 */
function lowerWhile(c, node, out, names) {
	if (!ts.isWhileStatement(node)) return
	lowerLoop(c, node.statement, out, { cond: node.expression, names })
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 * @param {string[]} [names] The labels the loop has
 */
function lowerFor(c, node, out, names) {
	if (!ts.isForStatement(node)) return
	const { initializer } = node
	if (initializer && ts.isVariableDeclarationList(initializer)) {
		lowerVariables(c, initializer, out)
	} else if (initializer) {
		lowerEffect(c, initializer, out)
	}
	lowerLoop(c, node.statement, out, { cond: node.condition, update: node.incrementor, names })
}

/**
 * `name: statement`. A loop keeps its labels, so that `break name` and `continue name` can leave it
 * from inside an inner loop. Any other statement becomes a block, which only `break name` leaves.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function lowerLabeled(c, node, out) {
	const fn = c.fn
	if (!fn || !ts.isLabeledStatement(node)) return
	/** @type {string[]} */
	const names = []
	/** @type {ts.Statement} */
	let body = node
	// a label that is used twice is TypeScript's to report
	while (ts.isLabeledStatement(body)) {
		names.push(body.label.text)
		body = body.statement
	}

	if (ts.isWhileStatement(body)) return lowerWhile(c, body, out, names)
	if (ts.isForStatement(body)) return lowerFor(c, body, out, names)

	const brk = `$brk${fn.labels++}`
	fn.loops.push({ brk, names })
	/** @type {Stmt[]} */
	const inner = []
	lowerStatement(c, body, inner)
	fn.loops.pop()
	out.push({ kind: 'block', label: brk, body: inner })
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function lowerJump(c, node, out) {
	if (!ts.isBreakStatement(node) && !ts.isContinueStatement(node)) return
	const loops = c.fn?.loops ?? []
	const name = node.label?.text

	// an unlabeled jump is about the innermost loop, and a block that is only labeled is not one
	const target = name
		? loops.findLast((l) => l.names.includes(name))
		: loops.findLast((l) => l.cont !== undefined)
	const label = ts.isBreakStatement(node) ? target?.brk : target?.cont
	// a jump to nowhere, or a `continue` to a block, is TypeScript's to report
	if (label) out.push({ kind: 'br', label })
}

/** @type {Feature} */
export const control = {
	name: 'control',
	printer,
	statements: [
		[SyntaxKind.WhileStatement, lowerWhile],
		[SyntaxKind.ForStatement, lowerFor],
		[SyntaxKind.BreakStatement, lowerJump],
		[SyntaxKind.ContinueStatement, lowerJump],
		[SyntaxKind.LabeledStatement, lowerLabeled],
	],
}
