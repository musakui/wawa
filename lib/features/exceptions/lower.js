import * as ts from '#/ts/adapter.js'
import { bareName, wasmName } from '#/names.js'
import { EXN_REF } from '#/refs.js'

import {
	DEFAULT_IMPORT_MODULE,
	callKey,
	getLocal,
	importSource,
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
import { lowerAll, lowerBlock, lowerEffect, lowerValue, ownVariables } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Feature,
 *   LowerContext,
 *   Param,
 *   Stmt,
 *   VariableLowerer
 * } from '#/types.d.ts'
 */

/**
 * The `Tag.match(...)` that is the whole body of a catch, as a statement or as a `return`
 *
 * @param {LowerContext} c
 * @param {ts.NodeArray<ts.Statement>} statements
 */
function matchOf(c, statements) {
	const [only] = statements
	if (statements.length !== 1 || !only) return
	const returned = ts.isReturnStatement(only)
	const expr = returned || ts.isExpressionStatement(only) ? only.expression : undefined
	if (expr && ts.isCallExpression(expr) && callKey(c, expr) === 'Tag.match') {
		return { call: expr, returned }
	}
}

/**
 * Whether a call makes a tag: `Tag.create` or `Tag.import`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
const isTagDeclaration = (c, call) => ['Tag.create', 'Tag.import'].includes(callKey(c, call) ?? '')

/**
 * The payload types of a `Tag.create<[...]>()` or `Tag.import<[...]>()` call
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
		!isTagDeclaration(c, init)
	) {
		c.report(
			node,
			'the tag must be a module-level const declared with `Tag.create` or `Tag.import`',
		)
		return
	}
	if (otherFile(c, decl, node, 'tags')) return
	return { name: wasmName(decl.name.text), types: tagPayload(c, init).types }
}

/**
 * `const T = Tag.create<[code: i32]>()`
 *
 * @type {VariableLowerer}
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
 * `const T = Tag.import<[code: i32]>(module?, field?)`
 *
 * @type {VariableLowerer}
 */
function lowerTagImport(c, list, decl, name, exported) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	if (!(list.flags & ts.NodeFlags.Const)) c.report(decl, 'a tag must be declared with `const`')
	if (exported) c.report(decl, 'an imported tag cannot be exported')
	const { types, errors } = tagPayload(c, call)
	for (const { node, text } of errors) c.report(node, text)
	// a bad import is still declared, so its uses do not report again
	const from = importSource(c, call, name.text) ?? {
		module: DEFAULT_IMPORT_MODULE,
		field: name.text,
	}
	;(c.module.tags ??= []).push({ name: wasmName(name.text), params: types, from, node: decl })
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
	 * A handler's body, with the catch binding available in it.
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

	const found = matchOf(c, clause.block.statements)
	if (found) {
		const matched = lowerMatch(c, fn, found.call, found.returned, bindingId)
		handlers.push(...matched.handlers)
		catchAll = matched.catchAll
	} else {
		catchAll = lowerHandler(clause.block, [])
	}

	out.push({ kind: 'try', id, body, handlers, catchAll })
}

/**
 * The cases of a `Tag.match(e, [Tag, (payload) => value], ...)`
 *
 * @param {LowerContext} c
 * @param {import('#/types.d.ts').FnState} fn
 * @param {ts.CallExpression} call
 * @param {boolean} returned
 * @param {number | undefined} bindingId
 */
function lowerMatch(c, fn, call, returned, bindingId) {
	/** @type {{ tag: string; locals: Param[]; body: Stmt[]; exn?: string }[]} */
	const handlers = []
	/** @type {{ body: Stmt[]; exn?: string } | undefined} */
	let catchAll

	const [subject, ...cases] = call.arguments
	const subjectSymbol = subject && ts.isIdentifier(subject) ? symbolOf(c, subject) : undefined
	if (bindingId === undefined || subjectSymbol?.id !== bindingId) {
		c.report(subject ?? call, '`Tag.match` must be given the catch binding')
	}

	const seen = new Set()
	for (const arg of cases) {
		const pair = ts.isArrayLiteralExpression(arg) ? arg.elements : undefined
		const [tagArg, handlerArg] = pair ?? []
		if (!pair || pair.length !== 2 || !tagArg || !handlerArg) {
			c.report(arg, 'a case is `[Tag, (payload) => value]`')
			continue
		}
		if (catchAll) c.report(arg, 'a case after `Tag.otherwise()` is unreachable')

		const otherwise = ts.isCallExpression(tagArg) && callKey(c, tagArg) === 'Tag.otherwise'
		const tag = otherwise ? { name: '', types: [] } : tagRef(c, tagArg)
		if (tag && !otherwise) {
			if (seen.has(tag.name)) c.report(arg, 'unreachable duplicate catch')
			seen.add(tag.name)
		}

		if (!ts.isArrowFunction(handlerArg)) {
			c.report(handlerArg, 'a handler is an arrow function')
			continue
		}
		if (ts.isBlock(handlerArg.body)) {
			c.report(
				handlerArg.body,
				'a handler is an expression, so it cannot `return`, `break` or `continue`',
			)
			continue
		}

		// the payload goes in the parameters, which are locals for the handler
		const stem = tag ? bareName(tag.name) : ''
		const locals = (tag?.types ?? []).map((type, i) => {
			const param = handlerArg.parameters[i]
			const named =
				param && ts.isIdentifier(param.name)
					? c.hooks.declare(c, param.name, type, false)
					: undefined
			if (named) return named
			const local = takeName(fn, `${stem}_${i}`, type)
			fn.locals.push(local)
			return local
		})

		// an assignment as the body of an arrow is written in parentheses
		let expr = handlerArg.body
		while (ts.isParenthesizedExpression(expr)) expr = expr.expression

		// a handler that rethrows asks for the exception in a local, which is what `exn` is
		/** @type {{ locals: Param[]; exn?: Param }} */
		const entry = { locals }
		if (bindingId !== undefined) (fn.caught ??= new Map()).set(bindingId, entry)

		/** @type {Stmt[]} */
		const body = []
		// a rethrow has no value to return
		const rethrows = ts.isCallExpression(expr) && callKey(c, expr) === 'Tag.rethrow'
		if (returned && !rethrows) {
			const value = lowerValue(c, expr)
			if (value.kind !== 'invalid') {
				fn.returns.push(value.type[0])
				body.push({ kind: 'return', value })
			}
		} else {
			lowerEffect(c, expr, body)
		}
		if (bindingId !== undefined) fn.caught?.delete(bindingId)

		const exn = entry.exn?.name
		if (otherwise) {
			catchAll = { body, exn }
		} else if (tag) {
			handlers.push({ tag: tag.name, locals, body, exn })
		}
	}
	return { handlers, catchAll }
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
	rethrow(
		c,
		node,
		node.expression,
		out,
		'only the caught value can be thrown, as `throw e` in a catch',
	)
}

/**
 * `Tag.rethrow(e)`, which is `throw e` for a handler of `Tag.match`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 * @param {Stmt[]} out
 */
function lowerRethrowCall(c, call, out) {
	const [e] = call.arguments
	// a missing argument, or one of the wrong type, is TypeScript's to report
	if (e)
		rethrow(c, e, e, out, 'only the caught value can be rethrown, as `Tag.rethrow(e)` in a catch')
}

/**
 * Throw the caught exception again, which needs it in a local
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report
 * @param {ts.Expression} e The expression that should be the catch binding
 * @param {Stmt[]} out
 * @param {string} notCaught What to report if it is not
 */
function rethrow(c, node, e, out, notCaught) {
	const fn = c.fn
	const symbol = ts.isIdentifier(e) ? symbolOf(c, e) : undefined
	if (!fn || !symbol || !fn.catchVars?.has(symbol.id)) {
		c.report(node, notCaught)
		return
	}
	const handler = fn.caught?.get(symbol.id)
	if (!handler) {
		c.report(node, 'the caught value is only available inside a catch branch')
		return
	}
	if (!handler.exn) {
		handler.exn = takeName(fn, 'exn', EXN_REF)
		fn.locals.push(handler.exn)
	}
	const exn = getLocal(EXN_REF, handler.exn.name)
	out.push({ kind: 'expr', expr: op([], 'throw_ref', [exn]) })
}

/** @type {Feature} */
export const exceptions = {
	name: 'exceptions',
	printer,
	statements: [
		[ts.SyntaxKind.TryStatement, lowerTry],
		[ts.SyntaxKind.ThrowStatement, lowerRethrow],
	],
	declarations: [
		[
			ts.SyntaxKind.VariableStatement,
			(c, node) =>
				ownVariables(c, node, { 'Tag.create': lowerTagDecl, 'Tag.import': lowerTagImport }),
		],
	],
	calls: [
		['Tag.create', { value: misuse('`Tag.create` must initialize a module-level const') }],
		['Tag.import', { value: misuse('`Tag.import` must initialize a module-level const') }],
		[
			'Tag.throw',
			{ value: misuse('`Tag.throw` is only valid as a statement'), effect: lowerThrow },
		],
		['Tag.match', { value: misuse('`Tag.match` must be the whole body of a `catch (e)`') }],
		[
			'Tag.rethrow',
			{
				value: misuse('`Tag.rethrow` is only valid as a statement or as the body of a handler'),
				effect: lowerRethrowCall,
			},
		],
		['Tag.otherwise', { value: misuse('`Tag.otherwise` is only valid as a case of `Tag.match`') }],
	],
	hooks: {
		/** Put the imported tags first, since imports come first in the index space */
		finish(c) {
			const { tags = [] } = c.module
			c.module.tags = [...tags.filter((t) => t.from), ...tags.filter((t) => !t.from)]
		},
		// the caught value itself is not a value
		reference: (c, node, symbol) =>
			c.fn?.catchVars?.has(symbol.id)
				? c.report(
						node,
						'the caught value can only be used as `Tag.match(e, ...)`, `Tag.rethrow(e)` or `throw e`',
					)
				: undefined,
	},
}
