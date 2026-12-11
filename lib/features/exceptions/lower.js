import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { bareName, wasmName } from '#/names.js'

import {
	INVALID,
	callKey,
	getLocal,
	isModuleLevel,
	misuse,
	op,
	otherFile,
	symbolOf,
	takeName,
	tupleTypes,
	unsupported,
	variableDecl,
} from '#/lower/context.js'
import { lowerAll, lowerBlock } from '#/lower/core.js'

import { printer } from './print.js'

/** Exceptions: `Tag.create`, `Tag.throw`, and `try` with a chain of `Tag.is` guards. */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   Param,
 *   Stmt
 * } from '#/types.d.ts'
 */

/**
 * Whether a node is a `Tag.is(...)` call
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {node is ts.CallExpression}
 */
const isTagIs = (c, node) => ts.isCallExpression(node) && callKey(c, node) === 'Tag.is'

/**
 * The payload types of a `Tag.create<[...]>()` call
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
function tagPayload(c, call) {
	const arg = call.typeArguments?.[0]
	if (!arg || !ts.isTupleTypeNode(arg)) {
		return {
			types: [],
			errors: [{ node: call, text: 'a tag needs a payload tuple' }],
		}
	}
	return tupleTypes(c, arg, 'tag payload')
}

/**
 * The tag a `Tag.throw` or `Tag.is` names: a module-level const initialized with `Tag.create`
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function tagRef(c, node) {
	const decl = variableDecl(ts.isIdentifier(node) ? symbolOf(c, node) : undefined)
	const init = decl?.initializer
	if (
		!decl ||
		!isModuleLevel(decl) ||
		!init ||
		!ts.isCallExpression(init) ||
		callKey(c, init) !== 'Tag.create'
	) {
		c.report(node, 'the tag must be a module-level const declared with `Tag.create`')
		return
	}
	if (otherFile(c, decl, node, 'tags')) return
	return { name: wasmName(decl.name.text), types: tagPayload(c, init).types }
}

/**
 * `const T = Tag.create<[code: i32]>()`
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {ts.VariableDeclaration} decl
 * @param {ts.Identifier} name
 * @param {boolean} exported
 */
function lowerTagDecl(c, list, decl, name, exported) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	if (!(list.flags & ts.NodeFlags.Const)) c.report(decl, 'a tag must be declared with `const`')
	const { types, errors } = tagPayload(c, call)
	for (const { node, text } of errors) c.report(node, text)
	;(c.module.tags ??= []).push({
		name: wasmName(name.text),
		params: types,
		exported: exported ? name.text : undefined,
		node: decl,
	})
}

/**
 * `Tag.throw(T, ...payload)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {Stmt[]} out
 */
function lowerThrow(c, node, out) {
	const [tagArg, ...payload] = node.arguments
	const tag = tagArg ? tagRef(c, tagArg) : undefined
	const args = lowerAll(c, payload)
	if (tag && args) out.push({ kind: 'expr', expr: op([], 'throw', args, [tag.name]) })
}

/**
 * `try { ... } catch { ... }`
 *
 * @param {LowerContext} c
 * @param {ts.Node} tryNode
 * @param {Stmt[]} out
 */
function lowerTry(c, tryNode, out) {
	const node = /** @type {ts.TryStatement} */ (tryNode)
	if (node.finallyBlock) unsupported(c, node.finallyBlock, '`finally`')
	if (node.catchClause) {
		lowerCatch(c, node, node.catchClause, out)
	} else if (!node.finallyBlock) {
		c.report(node, 'a `try` needs a `catch`')
	}
}

/**
 * The `try` and `catch`: `catch { ... }`, or `catch (e)` with an `if (Tag.is(e, T)) ... else ...`
 * chain. The chain is read at compile time into catch clauses, since a guard cannot be tested at
 * runtime.
 *
 * @param {LowerContext} c
 * @param {ts.TryStatement} node
 * @param {ts.CatchClause} clause
 * @param {Stmt[]} out
 */
function lowerCatch(c, node, clause, out) {
	const fn = c.fn
	if (!fn) return

	const body = lowerBlock(c, node.tryBlock)

	const id = fn.labels++
	const binding = clause.variableDeclaration
	/** @type {number | undefined} */
	let bindingId
	if (binding) {
		if (!ts.isIdentifier(binding.name) || binding.type || binding.initializer) {
			c.report(binding, 'the catch binding must be a plain identifier')
		} else {
			bindingId = symbolOf(c, binding.name)?.id
			if (bindingId !== undefined) {
				;(fn.catchVars ??= new Set()).add(bindingId)
			}
		}
	}

	/**
	 * A handler's body, with the catch binding available in it. A `throw e` in it asks for the
	 * exception to be kept in a local, which is what `exn` is.
	 *
	 * @param {ts.Node} stmt
	 * @param {Param[]} locals
	 */
	function lowerHandler(stmt, locals) {
		/** @type {{ locals: Param[]; exn?: Param }} */
		const entry = { locals }
		if (bindingId !== undefined && fn) {
			;(fn.caught ??= new Map()).set(bindingId, entry)
		}
		const handlerBody = lowerBlock(c, stmt)
		if (bindingId !== undefined) fn?.caught?.delete(bindingId)
		return { body: handlerBody, exn: entry.exn?.name }
	}

	/** @type {{ tag: string; locals: Param[]; body: Stmt[]; exn?: string }[]} */
	const handlers = []
	/** @type {{ body: Stmt[]; exn?: string } | undefined} */
	let catchAll

	const statements = clause.block.statements
	let cur = statements[0]
	if (cur && ts.isIfStatement(cur) && isTagIs(c, cur.expression)) {
		if (statements.length > 1) {
			c.report(statements[1], 'a catch chain must be a single if/else chain')
		}
		const seen = new Set()
		while (cur && ts.isIfStatement(cur)) {
			const test = cur.expression
			if (!isTagIs(c, test)) {
				c.report(test, 'catch conditions must be `Tag.is(e, Tag)`')
				break
			}
			const [subject, tagArg] = test.arguments
			const subjectSymbol = subject && ts.isIdentifier(subject) ? symbolOf(c, subject) : undefined
			if (bindingId === undefined || subjectSymbol?.id !== bindingId) {
				c.report(subject ?? test, 'catch conditions must test the catch binding')
			}
			const tag = tagArg ? tagRef(c, tagArg) : undefined
			if (tag) {
				if (seen.has(tag.name)) c.report(test, 'unreachable duplicate catch')
				seen.add(tag.name)
			}

			const stem = tag ? bareName(tag.name) : ''
			const locals = (tag?.types ?? []).map((type, i) => {
				const local = takeName(fn, `${stem}_${i}`, type)
				fn.locals.push(local)
				return local
			})
			const handler = lowerHandler(cur.thenStatement, locals)
			if (tag) handlers.push({ tag: tag.name, locals, ...handler })

			// without a final `else` there is no `catch_all`, so what no guard matches propagates
			const next = cur.elseStatement
			if (!next) break
			if (ts.isIfStatement(next)) {
				cur = next
				continue
			}
			catchAll = lowerHandler(next, [])
			break
		}
	} else {
		catchAll = lowerHandler(clause.block, [])
	}

	out.push({ kind: 'try', id, body, handlers, catchAll })
}

/**
 * `Tag.arg(e, n)`: the payload of the caught value, in the branch for its tag
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerArg(c, node) {
	const [subject, indexArg] = node.arguments
	// a missing argument, or one of the wrong type, is TypeScript's to report
	if (!subject || !indexArg || node.arguments.length !== 2) return INVALID
	const symbol = ts.isIdentifier(subject) ? symbolOf(c, subject) : undefined
	if (!symbol || !c.fn?.catchVars?.has(symbol.id)) {
		return c.report(subject, 'the payload is read from the catch binding')
	}

	const handler = c.fn.caught?.get(symbol.id)
	if (!handler) return c.report(node, 'the payload is only available in a `Tag.is(e, T)` branch')
	if (!ts.isNumericLiteral(indexArg)) {
		return c.report(indexArg, 'the index of `Tag.arg` must be a literal')
	}
	const local = handler.locals[Number(indexArg.text)]
	return local
		? getLocal(local.type, local.name)
		: c.report(indexArg, 'the index of `Tag.arg` is past the end of the payload')
}

/**
 * `throw e`, in a catch: throw the caught exception again
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function lowerRethrow(c, node, out) {
	if (!ts.isThrowStatement(node)) return
	const fn = c.fn
	const e = node.expression
	const symbol = ts.isIdentifier(e) ? symbolOf(c, e) : undefined
	if (!fn || !symbol || !fn.catchVars?.has(symbol.id)) {
		c.report(node, 'only the caught value can be thrown, as `throw e` in a catch')
		return
	}
	const handler = fn.caught?.get(symbol.id)
	if (!handler) {
		c.report(node, 'the caught value is only available inside a catch branch')
		return
	}
	if (!handler.exn) {
		handler.exn = takeName(fn, 'exn', 'exnref')
		fn.locals.push(handler.exn)
	}
	const exn = getLocal('exnref', handler.exn.name)
	out.push({ kind: 'expr', expr: op([], 'throw_ref', [exn]) })
}

/** @type {Feature} */
export const exceptions = {
	name: 'exceptions',
	printer,
	statements: [
		[SyntaxKind.TryStatement, lowerTry],
		[SyntaxKind.ThrowStatement, lowerRethrow],
	],
	calls: [
		[
			'Tag.create',
			{
				value: misuse('`Tag.create` must initialize a module-level const'),
				global: lowerTagDecl,
			},
		],
		[
			'Tag.throw',
			{ value: misuse('`Tag.throw` is only valid as a statement'), effect: lowerThrow },
		],
		['Tag.is', { value: misuse('`Tag.is` is only valid as a condition in a catch chain') }],
		['Tag.arg', { value: lowerArg }],
	],
	hooks: {
		// the caught value itself is not a value
		reference: (c, node, symbol) =>
			c.fn?.catchVars?.has(symbol.id)
				? c.report(
						node,
						'the caught value can only be used as `Tag.is(e, T)`, `Tag.arg(e, n)` or `throw e`',
					)
				: undefined,
	},
}
