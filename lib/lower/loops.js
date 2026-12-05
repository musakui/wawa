import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { lowerBlock, lowerCondition, lowerEffect, lowerVariables } from './core.js'

/**
 * Loops: `while`, `for`, `break` and `continue`.
 *
 * Every loop lowers to one fixed shape, so `break` and `continue` need no special cases. `fn.loops`
 * (in `FnState`) is the stack of the loops being lowered. `fn.labels` is shared with `try`, which
 * takes its ids from the same counter.
 *
 * `closures.js` reads `ts.isForStatement` in `analyzeCaptures` to find the variables a `for`
 * declares (`c.loopVars`), because a closure needs a fresh copy of each one per iteration. That
 * stays there.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   Stmt
 * } from '../types'
 */

/**
 * @param {LowerContext} c
 * @param {ts.Node} body
 * @param {Stmt[]} out
 * @param {{ cond?: ts.Expression; update?: ts.Expression }} parts
 */
function lowerLoop(c, body, out, { cond, update }) {
	const fn = c.fn
	if (!fn) return
	const n = fn.labels++
	const label = { brk: `$brk${n}`, loop: `$loop${n}`, cont: `$cont${n}` }

	/** @type {Stmt[]} */
	const loopBody = []
	if (cond) {
		const test = lowerCondition(c, cond)
		if (test.kind !== 'invalid') {
			/** @type {Expr} */
			const negated = { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [test] }
			loopBody.push({ kind: 'br', label: label.brk, cond: negated })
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
 */
function lowerWhile(c, node, out) {
	if (!ts.isWhileStatement(node)) return
	lowerLoop(c, node.statement, out, { cond: node.expression })
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function lowerFor(c, node, out) {
	if (!ts.isForStatement(node)) return
	const { initializer } = node
	if (initializer && ts.isVariableDeclarationList(initializer)) {
		lowerVariables(c, initializer, out)
	} else if (initializer) {
		lowerEffect(c, initializer, out)
	}
	lowerLoop(c, node.statement, out, { cond: node.condition, update: node.incrementor })
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function lowerJump(c, node, out) {
	if (!ts.isBreakStatement(node) && !ts.isContinueStatement(node)) return
	const loop = c.fn?.loops.at(-1)
	if (!loop) {
		c.report(node, `'${node.getText()}' outside of a loop`)
		return
	}
	out.push({ kind: 'br', label: ts.isBreakStatement(node) ? loop.brk : loop.cont })
}

/** @type {Feature} */
export const loops = {
	name: 'loops',
	statements: [
		[SyntaxKind.WhileStatement, lowerWhile],
		[SyntaxKind.ForStatement, lowerFor],
		[SyntaxKind.BreakStatement, lowerJump],
		[SyntaxKind.ContinueStatement, lowerJump],
	],
}
