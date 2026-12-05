import * as ts from '#/ts/adapter.js'
import { INVALID, tupleTypes } from './context.js'
import { lowerCall, lowerValue } from './core.js'

/**
 * Tuples: a function that returns several values, and a destructuring that takes them apart.
 *
 * A tuple return type is a multi-value result. A tuple is not a value of its own, so it can only be
 * returned, as `[a, b]` or from a call, and destructured where a call returns it.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   Stmt,
 *   ValidExpr
 * } from '../types'
 */

const BOXED_DESTRUCTURE =
	'a variable that a closure captures and that changes cannot come from destructuring; copy it into a new variable first'

/**
 * The results of a function declared with a tuple return type, if it is one.
 *
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration} decl
 * @param {boolean} [report] Whether to report what is wrong with it
 */
function tupleResults(c, decl, report = false) {
	const node = decl.type
	if (!node || !ts.isTupleTypeNode(node)) return
	const { types, errors } = tupleTypes(c, node, 'tuple')
	if (report) {
		for (const e of errors) c.report(e.node, e.text)
		if (!node.elements.length) c.report(node, 'an empty tuple is not supported; use `void`')
	}
	return types
}

/**
 * The value of a `return` in a function with a tuple return type: a literal `[a, b]`, or a call to
 * a function that returns a tuple. TypeScript checks it against the annotation.
 *
 * @param {LowerContext} c
 * @param {ts.Expression} node
 * @returns {Expr}
 */
function lowerTupleReturn(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression

	if (ts.isArrayLiteralExpression(node)) {
		/** @type {ValidExpr[]} */
		const items = []
		let ok = true
		for (const element of node.elements) {
			if (ts.isSpreadElement(element) || ts.isOmittedExpression(element)) {
				c.report(element, 'a returned tuple needs one value per element')
				ok = false
				continue
			}
			const item = lowerValue(c, element)
			if (item.kind === 'invalid') ok = false
			else items.push(item)
		}
		if (!ok) return INVALID
		return { kind: 'tuple', type: items.map((i) => i.type[0]), items }
	}

	const value = ts.isCallExpression(node) ? lowerCall(c, node) : undefined
	if (!value) return c.report(node, 'a tuple can only be returned as `[a, b]` or from a call')
	return value
}

/**
 * `const [a, , c] = f()`, where `f` returns a tuple. Holes and unlisted trailing results are
 * dropped.
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclaration} decl
 * @param {ts.ArrayBindingPattern} pattern
 * @param {Stmt[]} out
 */
function lowerDestructure(c, decl, pattern, out) {
	const init = decl.initializer
	const value = init && ts.isCallExpression(init) ? lowerCall(c, init) : INVALID
	let ok = value.kind !== 'invalid'
	if (!init || !ts.isCallExpression(init)) {
		c.report(decl, 'destructuring needs a call that returns a tuple')
	} else if (value.kind !== 'invalid' && value.type.length < 2) {
		c.report(decl, 'only a call that returns a tuple can be destructured')
		ok = false
	}
	// the names are declared whatever went wrong, so uses of them do not report again
	const types = value.kind === 'invalid' ? [] : value.type

	/** @type {(string | null)[]} */
	const targets = []
	pattern.elements.forEach((element, i) => {
		// a hole is an empty element
		if (ts.isOmittedExpression(element) || (!element.name && !element.dotDotDotToken)) {
			targets.push(null)
		} else {
			// declare the name even when the element is invalid, so uses of it do not report again
			const info =
				element.name && ts.isIdentifier(element.name)
					? c.hooks.declare(c, element.name, types[i] ?? 'i32', false)
					: undefined
			if (element.dotDotDotToken || element.initializer || !info) {
				c.report(element, 'only plain names can be destructured from a tuple')
				ok = false
			} else if (info.box) {
				c.report(element, BOXED_DESTRUCTURE)
				ok = false
			} else if (ok && i >= types.length) {
				c.report(element, 'the tuple has fewer elements than this')
				ok = false
			} else {
				targets.push(info.name)
			}
		}
	})
	if (!ok || value.kind === 'invalid') return
	while (targets.length < types.length) targets.push(null)
	out.push({ kind: 'destructure', targets, value })
}

/** @type {Feature} */
export const tuples = {
	name: 'tuples',
	hooks: {
		tupleResults,
		tupleReturn: lowerTupleReturn,
		destructure: lowerDestructure,
	},
}
