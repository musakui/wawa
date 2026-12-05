import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isFnLike, isLambda } from './syntax.js'
import { ENV, bareName, mangle } from '#/names.js'
import {
	defaultHooks,
	newFn,
	notWasm,
	sigOf,
	symbolOf,
	takeName,
	typeList,
	typeName,
} from './context.js'
import { closureValue, noEnv } from './function-values.js'
import { endBody, lowerEffect, lowerParams, lowerStatement, lowerValue } from './core.js'

/**
 * Closures: an arrow function or function expression that can use the variables around it.
 *
 * A closure holds a copy of each variable it captures, in an environment. A variable that a closure
 * captures and that is assigned would drift from its copies, so it lives in a box that every
 * function shares, and the copies are of the box.
 */

/**
 * @import {
 *   Expr,
 *   Feature,
 *   FnState,
 *   LowerContext,
 *   RefType,
 *   Stmt,
 *   Unusable,
 *   ValidExpr,
 *   ValType,
 *   VarRef
 * } from '../types'
 */

/**
 * Take a unique WAT name for a local or parameter
 *
 * @param {LowerContext} c
 * @param {ts.Identifier} id
 * @param {ValType} type
 * @param {boolean} isParam
 */
function declareLocal(c, id, type, isParam) {
	const fn = c.fn
	if (!fn) return
	const symbol = symbolOf(c, id)
	if (!symbol || !c.boxed.has(symbol.id)) return defaultHooks.declare(c, id, type, isParam)

	const base = mangle(id.text)
	const box = boxStruct(c, type)
	// a parameter arrives as a value, and is moved into a box that the body works with
	const raw = isParam ? takeName(fn, base, type) : undefined
	const cell = {
		...takeName(fn, isParam ? `${base}_box` : base, box.ref),
		box: { struct: box.name, value: type },
	}
	fn.byId.set(symbol.id, cell)
	fn.locals.push(cell)
	if (!raw) return cell
	fn.prologue.push({
		kind: 'set',
		scope: 'local',
		name: cell.name,
		value: {
			kind: 'struct.new',
			type: [box.ref],
			struct: box.name,
			args: [{ kind: 'local', type: [type], name: raw.name }],
		},
	})
	return raw
}

/**
 * The struct that holds a variable a closure shares with the function that made it
 *
 * @param {LowerContext} c
 * @param {ValType} value
 */
function boxStruct(c, value) {
	/** @type {RefType} */
	const name = `$box.${value.replace(/[^A-Za-z0-9_.$]+/g, '_')}`
	if (!c.module.structs.some((s) => s.name === name)) {
		c.module.structs.push({ name, fields: [{ name: '$v', type: value, mutable: true }] })
	}
	return { name, ref: name }
}

/** @type {Unusable} */
const UNUSABLE = { kind: 'unusable' }

/**
 * How `fn` reaches a variable. One of an enclosing function is captured: it is copied into the
 * environment of `fn`, and of every closure between, which is how the lifted code sees it.
 *
 * @param {LowerContext} c
 * @param {FnState} fn
 * @param {number} id Symbol id
 * @param {ts.Node} node Where it is used
 * @returns {VarRef | Unusable | undefined}
 */
function resolveVar(c, fn, id, node) {
	const own = fn.byId.get(id)
	if (own) return { kind: 'own', info: own }
	const known = fn.captures.get(id)
	if (known) return { kind: 'capture', fn, capture: known }
	if (!fn.parent) return
	if (c.initializing.has(id)) {
		c.report(node, 'a closure cannot refer to the variable it is being assigned to')
		return UNUSABLE
	}
	if (c.loopVars.has(id)) {
		c.report(
			node,
			'a closure cannot capture a variable declared in a `for` header; copy it into a `const` first',
		)
		return UNUSABLE
	}
	const outer = resolveVar(c, fn.parent, id, node)
	if (!outer || outer.kind === 'unusable') return outer
	const stored = outer.kind === 'own' ? outer.info : outer.capture
	const index = fn.captures.size
	const capture = { index, field: `$c${index}`, type: stored.type, box: stored.box, outer }
	fn.captures.set(id, capture)
	return { kind: 'capture', fn, capture }
}

/**
 * What a variable holds as `ref` reaches it: its value, or the box with the value in it
 *
 * @param {VarRef} ref
 * @returns {ValidExpr}
 */
function readStored(ref) {
	if (ref.kind === 'own') return { kind: 'local', type: [ref.info.type], name: ref.info.name }
	const env = ref.fn.env
	if (!env) throw new Error('a function with captures has an environment')
	return {
		kind: 'struct.get',
		type: [ref.capture.type],
		struct: env.struct,
		field: ref.capture.field,
		obj: { kind: 'local', type: [env.struct], name: env.local },
	}
}

/** @param {VarRef} ref */
const boxOf = (ref) => (ref.kind === 'own' ? ref.info.box : ref.capture.box)

/**
 * The value of a variable
 *
 * @param {VarRef} ref
 * @returns {ValidExpr}
 */
function readVar(ref) {
	const stored = readStored(ref)
	const box = boxOf(ref)
	return box
		? { kind: 'struct.get', type: [box.value], struct: box.struct, field: '$v', obj: stored }
		: stored
}

/**
 * Assign a variable
 *
 * @param {LowerContext} c
 * @param {VarRef} ref
 * @param {Expr} value
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
function writeVar(c, ref, value, node, out) {
	const box = boxOf(ref)
	if (box) {
		out.push({ kind: 'struct.set', struct: box.struct, field: '$v', obj: readStored(ref), value })
	} else {
		defaultHooks.write(c, ref, value, node, out)
	}
}

/** @param {ts.Node} n */
const isFunctionLike = (n) => isFnLike(n) || ts.isMethodDeclaration(n)

/**
 * Find what a closure captures and changes, which must live in a box, and what it cannot capture
 *
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration} root
 */
function analyzeCaptures(c, root) {
	/** @type {ts.Node[]} */
	const fns = [root]
	let any = false
	const find = (/** @type {ts.Node} */ n) => {
		if (isLambda(n)) any = true
		else n.forEachChild(find)
	}
	root.forEachChild(find)
	if (!any) return

	/** @type {Set<number>} */
	const captured = new Set()
	/** @type {Set<number>} */
	const assigned = new Set()
	const visit = (/** @type {ts.Node} */ n) => {
		const lambda = isLambda(n)
		if (lambda) fns.push(n)
		if (ts.isIdentifier(n)) {
			const symbol = symbolOf(c, n)
			const decl = symbol?.valueDeclaration?.resolve()
			if (
				symbol &&
				decl &&
				(ts.isVariableDeclaration(decl) ||
					decl.kind === SyntaxKind.BindingElement ||
					decl.kind === SyntaxKind.Parameter)
			) {
				/** @type {ts.Node | undefined} */
				let owner = decl.parent
				while (owner && !isFunctionLike(owner) && owner.kind !== SyntaxKind.SourceFile) {
					owner = owner.parent
				}
				if (owner && owner !== fns.at(-1) && isFunctionLike(owner)) captured.add(symbol.id)
				const p = n.parent
				if (
					p &&
					ts.isBinaryExpression(p) &&
					p.operatorToken.kind === SyntaxKind.EqualsToken &&
					p.left === n
				) {
					assigned.add(symbol.id)
				}
				if (ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) && decl.name === n) {
					const list = decl.parent
					if (ts.isVariableDeclarationList(list) && ts.isForStatement(list.parent)) {
						c.loopVars.add(symbol.id)
					}
				}
			}
		}
		n.forEachChild(visit)
		if (lambda) fns.pop()
	}
	root.forEachChild(visit)
	for (const id of captured) if (assigned.has(id)) c.boxed.add(id)
}

/**
 * An arrow function or function expression. The code is lifted to a function of its own that takes
 * its environment first; the value is that code and an environment holding what it captured.
 *
 * @param {LowerContext} c
 * @param {ts.Node} lambda An arrow function or function expression
 * @returns {Expr}
 */
function lowerLambda(c, lambda) {
	const node = /** @type {ts.ArrowFunction | ts.FunctionExpression} */ (lambda)
	const outer = c.fn
	if (!outer) return c.report(node, 'a closure can only be made inside a function')
	const sig = sigOf(c, c.project.typeOf(node))
	if (!sig) {
		return c.report(
			node,
			`a closure's parameters and result must be WASM types, but its type is '${typeName(c, node)}'`,
		)
	}

	const name = `${outer.name}.${outer.lambdas++}`
	/** @type {RefType} */
	const envStruct = `$env.${bareName(name)}`
	const fn = newFn(name, outer)
	fn.taken.add('env')
	fn.env = { struct: envStruct, local: takeName(fn, 'env_cast', envStruct).name }

	c.fn = fn
	const params = lowerParams(c, node, (param, wasmType) => {
		if (!wasmType) notWasm(c, param, typeName(c, param.name))
	})

	/** @type {Stmt[]} */
	const body = []
	if (ts.isBlock(node.body)) {
		lowerStatement(c, node.body, body)
	} else if (sig.result === 'void') {
		lowerEffect(c, node.body, body)
	} else {
		const value = lowerValue(c, node.body)
		if (value.kind !== 'invalid') body.push({ kind: 'return', value })
	}
	c.fn = outer

	const results = typeList(sig.result)
	endBody(body, results)

	const captures = [...fn.captures.values()]
	/** @type {Stmt[]} */
	const cast = []
	if (captures.length) {
		c.module.structs.push({
			name: envStruct,
			fields: captures.map((cap) => ({ name: cap.field, type: cap.type, mutable: false })),
		})
		fn.locals.push({ name: fn.env.local, type: envStruct })
		cast.push({
			kind: 'set',
			scope: 'local',
			name: fn.env.local,
			value: {
				kind: 'ref.cast',
				type: [envStruct],
				value: { kind: 'local', type: [ENV], name: '$env' },
			},
		})
	}
	c.module.funcs.push({
		name,
		params: [{ name: '$env', type: ENV }, ...params],
		results,
		locals: fn.locals,
		type: sig.name,
		body: [...cast, ...fn.prologue, ...body],
		node,
	})

	/** @type {Expr} */
	const env = captures.length
		? {
				kind: 'struct.new',
				type: [envStruct],
				struct: envStruct,
				args: captures.map((cap) => readStored(cap.outer)),
			}
		: noEnv()
	return closureValue(c, sig, name, env)
}

/** @type {Feature} */
export const closures = {
	name: 'closures',
	requires: ['functionValues'],
	expressions: [
		[SyntaxKind.ArrowFunction, lowerLambda],
		[SyntaxKind.FunctionExpression, lowerLambda],
	],
	hooks: {
		analyze: analyzeCaptures,
		declare: declareLocal,
		resolve: resolveVar,
		read: readVar,
		write: writeVar,
	},
}
