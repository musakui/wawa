import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { bareName, wasmName } from '#/names.js'
import {
	acrossJs,
	callKey,
	isModuleLevel,
	reportAcross,
	symbolOf,
	takeName,
	tupleTypes,
	unsupported,
} from './context.js'
import { lowerAll, lowerBlock } from './core.js'

/**
 * Exceptions: `Tag.create`, `Tag.throw`, and `try` with a chain of `Tag.is` guards.
 *
 * A tag has a fixed signature, and WASM has no instruction to test whether a caught value has a
 * tag. So the guard chain is read at compile time into `catch` clauses, and the caught value is not
 * a value: only its payload can be used, as `e.args[n]` in the branch for its tag.
 */

/**
 * @import {
 *   CallForm,
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   Param,
 *   Stmt
 * } from '../types'
 */

/**
 * What a call used as a value says, for a call that is only valid somewhere else
 *
 * @param {string} text
 * @returns {CallForm['value']}
 */
const misuse = (text) => (c, call) => c.report(call, text)

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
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
			errors: [{ node: call, text: 'a tag needs a payload tuple, e.g. Tag.create<[code: i32]>()' }],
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
	const symbol = ts.isIdentifier(node) ? symbolOf(c, node) : undefined
	const decl = symbol?.valueDeclaration?.resolve()
	const init = decl && ts.isVariableDeclaration(decl) ? decl.initializer : undefined
	if (
		!decl ||
		!ts.isVariableDeclaration(decl) ||
		!ts.isIdentifier(decl.name) ||
		!isModuleLevel(decl) ||
		!init ||
		!ts.isCallExpression(init) ||
		callKey(c, init) !== 'Tag.create'
	) {
		c.report(node, 'the tag must be a module-level const declared with `Tag.create`')
		return
	}
	if (decl.getSourceFile().fileName !== c.file.fileName) {
		unsupported(c, node, 'using tags from other files')
		return
	}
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
	if (exported)
		reportAcross(
			c,
			decl,
			types.find((t) => acrossJs(c, t)),
		)
	c.module.tags.push({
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
	if (tag && args) out.push({ kind: 'throw', tag: tag.name, args })
}

/**
 * `try { body } catch { ... }` or `catch (e)` with an `if (Tag.is(e, T)) ... else ...` chain. The
 * chain is read at compile time into catch clauses, since a guard cannot be tested at runtime.
 *
 * @param {LowerContext} c
 * @param {ts.Node} tryNode
 * @param {Stmt[]} out
 */
function lowerTry(c, tryNode, out) {
	const node = /** @type {ts.TryStatement} */ (tryNode)
	const fn = c.fn
	if (!fn) return
	const clause = node.catchClause
	if (!clause) {
		if (!node.finallyBlock) c.report(node, 'a `try` needs a `catch`')
		return
	}

	const body = lowerBlock(c, node.tryBlock)

	const id = fn.labels++
	const binding = clause.variableDeclaration
	let bindingId
	if (binding) {
		if (!ts.isIdentifier(binding.name) || binding.type || binding.initializer) {
			c.report(binding, 'the catch binding must be a plain identifier')
		} else {
			bindingId = symbolOf(c, binding.name)?.id
			if (bindingId !== undefined) fn.catchVars.add(bindingId)
		}
	}

	/** @type {{ tag: string; locals: Param[]; body: Stmt[] }[]} */
	const handlers = []
	/** @type {Stmt[] | undefined} */
	let catchAll

	const statements = clause.block.statements
	let cur = statements[0]
	if (cur && ts.isIfStatement(cur) && isTagIs(c, cur.expression)) {
		if (statements.length > 1) {
			c.report(statements[1], 'a catch chain must be a single if/else chain')
		}
		const seen = new Set()
		while (cur && ts.isIfStatement(cur)) {
			const { expression } = cur
			const test =
				ts.isCallExpression(expression) && isTagIs(c, expression) ? expression : undefined
			if (!test) {
				c.report(expression, 'catch conditions must be `Tag.is(e, Tag)`')
				break
			}
			const [subject, tagArg] = test.arguments
			const subjectSymbol = subject && ts.isIdentifier(subject) ? symbolOf(c, subject) : undefined
			if (bindingId === undefined || subjectSymbol?.id !== bindingId) {
				c.report(subject ?? test, 'catch conditions must test the catch binding')
			}
			const tag = tagArg ? tagRef(c, tagArg) : undefined
			if (tag && seen.has(tag.name)) c.report(test, 'unreachable duplicate catch')
			if (tag) seen.add(tag.name)

			const stem = tag ? bareName(tag.name) : ''
			const locals = (tag?.types ?? []).map((type, i) => {
				const local = takeName(fn, `${stem}_${i}`, type)
				fn.locals.push(local)
				return local
			})
			if (bindingId !== undefined) fn.caught.set(bindingId, { locals })
			const handlerBody = lowerBlock(c, cur.thenStatement)
			if (bindingId !== undefined) fn.caught.delete(bindingId)
			if (tag) handlers.push({ tag: tag.name, locals, body: handlerBody })

			const next = cur.elseStatement
			if (!next) {
				c.report(cur, 'a catch chain must end in `else`, or unmatched exceptions would propagate')
				break
			}
			if (ts.isIfStatement(next)) {
				cur = next
				continue
			}
			catchAll = lowerBlock(c, next)
			break
		}
	} else {
		catchAll = lowerBlock(c, clause.block)
	}

	out.push({ kind: 'try', id, body, handlers, catchAll })
}

/**
 * `e.args[n]`: the payload of the caught value, in the branch for its tag
 *
 * @param {LowerContext} c
 * @param {ts.Node} access
 * @returns {Expr}
 */
function lowerPayload(c, access) {
	const node = /** @type {ts.ElementAccessExpression} */ (access)
	const args = node.expression
	const id =
		ts.isPropertyAccessExpression(args) && args.name.text === 'args' ? args.expression : undefined
	const symbol = id && ts.isIdentifier(id) ? symbolOf(c, id) : undefined
	if (!symbol || !c.fn?.catchVars.has(symbol.id)) return unsupported(c, node)

	const handler = c.fn.caught.get(symbol.id)
	if (!handler) return c.report(node, 'the payload is only available in a `Tag.is(e, T)` branch')
	const index = ts.isNumericLiteral(node.argumentExpression)
		? Number(node.argumentExpression.text)
		: Number.NaN
	const local = handler.locals[index]
	return local
		? { kind: 'local', type: [local.type], name: local.name }
		: c.report(node.argumentExpression, '`args` index must be a literal in range')
}

/** @type {Feature} */
export const exceptions = {
	name: 'exceptions',
	statements: [[SyntaxKind.TryStatement, lowerTry]],
	expressions: [[SyntaxKind.ElementAccessExpression, lowerPayload]],
	calls: [
		[
			'Tag.create',
			{
				value: misuse('`Tag.create` must initialize a module-level const'),
				global: lowerTagDecl,
			},
		],
		['Tag.throw', { value: misuse('`Tag.throw` must be its own statement'), effect: lowerThrow }],
		['Tag.is', { value: misuse('`Tag.is` is only valid as a condition in a catch chain') }],
	],
	hooks: {
		// the caught value itself is not a value
		reference: (c, node, symbol) =>
			c.fn?.catchVars.has(symbol.id)
				? c.report(node, 'the caught value can only be used as `Tag.is(e, T)` or `e.args[n]`')
				: undefined,
	},
}
