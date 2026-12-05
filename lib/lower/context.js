import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { unsupportedMessage } from './syntax.js'
import { isRef, isValue, mangle, nonNull, wasmName } from '#/names.js'

/** @import {Symbol} from 'typescript/unstable/sync' */
/**
 * @import {
 *   Diagnostic,
 *   Expr,
 *   FnState,
 *   Hooks,
 *   Invalid,
 *   LocalInfo,
 *   LowerContext,
 *   Project,
 *   ValType
 * } from '../types'
 */

/** Module name for a top-level `declare function` or `declare const` */
export const DEFAULT_IMPORT_MODULE = 'env'

export const NO_V128_ACROSS = 'v128 cannot cross the JS boundary'
export const NO_REF_ACROSS = 'GC references (structs) cannot cross the JS boundary'

/**
 * Why a type cannot be in the signature of an export or import, if it cannot
 *
 * @param {LowerContext} c
 * @param {ValType | 'void'} [type]
 */
export const acrossJs = (c, type) =>
	type === 'v128'
		? NO_V128_ACROSS
		: isRef(type) && sigOf(c, nonNull(type))
			? NO_REF_ACROSS
			: undefined

/**
 * Report a type that cannot be in the signature of an export or import, if it is one
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ValType | 'void'} [type]
 */
export function reportAcross(c, node, type) {
	const why = acrossJs(c, type)
	if (why) c.report(node, why)
}

/** The comparison operators, by the instruction name they share on every number type */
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
 * The instruction a comparison operator lowers to on a type, such as `i32.lt_s` for `<`, or nothing
 * if `kind` is not a comparison or `type` is not a number. Integer orderings are signed, since
 * `i32` and `i64` have no unsigned form. Floats have no suffix.
 *
 * @param {SyntaxKind} kind
 * @param {unknown} type
 */
export function comparisonInstruction(kind, type) {
	const method = COMPARISONS.get(kind)
	if (!method) return
	if (type === 'f32' || type === 'f64') return `${type}.${method}`
	if (type !== 'i32' && type !== 'i64') return
	return method === 'eq' || method === 'ne' ? `${type}.${method}` : `${type}.${method}_s`
}

/**
 * An expression that remembers the source it came from. One that already knows keeps it, so the
 * innermost node wins. The expression is copied rather than changed, since a hook may hand out the
 * same one for several uses.
 *
 * @param {Expr} e
 * @param {ts.Node} node
 * @returns {Expr}
 */
export const at = (e, node) => (e.kind === 'invalid' || e.node ? e : { ...e, node })

/** @type {Invalid} */
export const INVALID = Object.freeze({ kind: 'invalid' })

/**
 * @param {ts.Node} node
 * @param {string} text
 * @returns {Diagnostic}
 */
export const diagnosticAt = (node, text) => ({
	fileName: node.getSourceFile().fileName,
	pos: node.getStart(),
	end: node.getEnd(),
	text,
})

/**
 * @param {LowerContext} c
 * @param {ts.Node} n
 * @param {string} [msg]
 */
export const unsupported = (c, n, msg) =>
	c.report(n, `unsupported syntax: ${msg ?? unsupportedMessage(n)}`)

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export function typeName(c, node) {
	const t = c.project.checker.getTypeAtLocation(node)
	return t ? c.project.checker.typeToString(t) : 'unknown'
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {string} [type]
 */
export const notWasm = (c, node, type) =>
	c.report(node, `type '${type ?? typeName(c, node)}' is not a WASM type`)

/**
 * The signature of a function type, if the type is one
 *
 * @param {LowerContext} c
 * @param {ValType | 'void'} [type]
 */
export const sigOf = (c, type) => (isValue(type) ? c.project.signatures.get(type) : undefined)

/**
 * Note that a type is used, which defines it in the module when it is a function type.
 *
 * @param {LowerContext} c
 * @param {ValType | 'void'} [type]
 */
function useType(c, type) {
	const sig = sigOf(c, type)
	if (sig && !c.module.sigs.some((s) => s.name === sig.name)) {
		c.module.sigs.push(sig)
		for (const t of [...sig.params, sig.result]) useType(c, t)
	}
	return type
}

/**
 * The WASM type of a node, which the checker only needs to be asked once
 *
 * @param {LowerContext} c
 * @param {Project} project
 * @param {ts.Node} node
 */
export function typeOf(c, project, node) {
	if (!c.types.has(node)) c.types.set(node, useType(c, project.typeOf(node)))
	return c.types.get(node)
}

/** @param {ValType | 'void'} [type] */
export const typeList = (type) => (isValue(type) ? [type] : [])

/**
 * The types of a tuple type node, and what is wrong with them. Nothing is reported here, since
 * callers differ (a tag is looked up from every `throw` and `catch`).
 *
 * @param {LowerContext} c
 * @param {ts.TupleTypeNode} arg
 * @param {string} what Names the tuple in messages
 */
export function tupleTypes(c, arg, what) {
	/** @type {ValType[]} */
	const types = []
	/** @type {{ node: ts.Node; text: string }[]} */
	const errors = []
	for (const element of arg.elements) {
		const member = ts.isNamedTupleMember(element) ? element : undefined
		const type = member ? member.type : element
		if (
			member?.dotDotDotToken ||
			member?.questionToken ||
			ts.isRestTypeNode(element) ||
			ts.isOptionalTypeNode(element)
		) {
			errors.push({ node: element, text: `${what} cannot have rest or optional elements` })
			continue
		}
		const wasm = c.project.typeOf(type)
		if (!wasm || wasm === 'void') {
			errors.push({
				node: element,
				text: `${what} type '${typeName(c, type)}' is not a WASM type`,
			})
		} else {
			types.push(wasm)
		}
	}
	return { types, errors }
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} n
 */
export const symbolOf = (c, n) => {
	if (!c.symbols.has(n)) {
		let sym = c.project.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(n) ? n.name : n)
		if (sym && sym.flags & ts.SymbolFlags.Alias) {
			sym = c.project.checker.getAliasedSymbol(sym)
		}
		c.symbols.set(n, sym)
	}
	return c.symbols.get(n)
}

/**
 * Which static a call is, as `Class.method`, if it is a call of an intrinsic one
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
export function callKey(c, call) {
	const callee = call.expression
	if (!ts.isPropertyAccessExpression(callee)) return
	const symbol = symbolOf(c, callee)
	if (!symbol || !c.project.isIntrinsic(symbol)) return
	const owner = symbolOf(c, callee.expression)
	return owner ? `${owner.name}.${symbol.name}` : undefined
}

/**
 * The declaration of a function a symbol names, preferring the one with a body
 *
 * @param {Symbol} symbol
 */
export function functionDecl(symbol) {
	/** @type {ts.FunctionDeclaration | undefined} */
	let decl
	for (const handle of symbol.declarations) {
		const n = handle.resolve()
		if (!n || !ts.isFunctionDeclaration(n)) continue
		if (n.body) return n
		decl ??= n
	}
	return decl
}

/**
 * Whether a variable declaration is at module level
 *
 * @param {ts.Node} decl
 */
export const isModuleLevel = (decl) => ts.isSourceFile(decl.parent.parent.parent)

/**
 * A name in WAT, qualified as `Host.<name>` when it is declared in a `declare namespace`
 *
 * @param {ts.Node} container The node the declaration is in
 * @param {string} name
 */
function qualifiedName(container, name) {
	const ns = ts.isModuleBlock(container) ? container.parent : undefined
	return wasmName(
		ns && ts.isModuleDeclaration(ns) && ts.isIdentifier(ns.name) ? `${ns.name.text}.${name}` : name,
	)
}

/**
 * What a memory declared in this file is called in WAT. Like a function import, a memory in
 * `declare namespace Host` is named `Host.<name>`.
 *
 * @param {ts.VariableDeclaration} decl
 */
export function memoryName(decl) {
	const name = ts.isIdentifier(decl.name) ? decl.name.text : ''
	return qualifiedName(decl.parent.parent.parent, name)
}

/**
 * What a function declaration is called in WAT. Declarations without a body are imports, and an
 * import in `declare namespace Host` is named `Host.<fn>`.
 *
 * @param {ts.FunctionDeclaration} decl
 */
export function funcName(decl) {
	const name = decl.name?.text ?? ''
	return decl.body ? wasmName(name) : qualifiedName(decl.parent, name)
}

/**
 * @param {string} name
 * @param {FnState} [parent]
 * @returns {FnState}
 */
export const newFn = (name, parent) => ({
	name,
	parent,
	taken: new Set(),
	byId: new Map(),
	locals: [],
	catchVars: new Set(),
	caught: new Map(),
	returns: [],
	loops: [],
	labels: 0,
	captures: new Map(),
	prologue: [],
	lambdas: 0,
})

/**
 * A unique name, suffixed if `base` is taken
 *
 * @param {FnState} fn
 * @param {string} base
 * @param {ValType} type
 * @returns {LocalInfo}
 */
export function takeName(fn, base, type) {
	let name = base
	for (let n = 1; fn.taken.has(name); n++) name = `${base}_${n}`
	fn.taken.add(name)
	return { name: `$${name}`, type }
}

/**
 * What lowering does without any feature: variables are plain locals, and there are no function
 * values, tuples, structs, exceptions or memories. A feature replaces the parts it changes.
 *
 * @type {Hooks}
 */
export const defaultHooks = {
	analyze() {},
	functionValue: (c, _decl, node) => unsupported(c, node, 'function values'),
	indirectCall: () => undefined,
	declare(c, id, type, isParam) {
		const fn = c.fn
		if (!fn) return
		const symbol = symbolOf(c, id)
		const info = takeName(fn, mangle(id.text), type)
		if (symbol) fn.byId.set(symbol.id, info)
		if (!isParam) fn.locals.push(info)
		return info
	},
	resolve(_c, fn, id) {
		const info = fn.byId.get(id)
		return info && { kind: 'own', info }
	},
	read(ref) {
		if (ref.kind !== 'own') throw new Error('only a closure reaches a variable it does not own')
		return { kind: 'local', type: [ref.info.type], name: ref.info.name }
	},
	write(c, ref, value, node, out) {
		if (ref.kind === 'own') {
			out.push({ kind: 'set', scope: 'local', name: ref.info.name, value })
		} else {
			c.report(node, 'a captured variable cannot be assigned here')
		}
	},
	tupleResults: () => undefined,
	tupleReturn: (c, node) => unsupported(c, node, 'tuples'),
	destructure: (c, decl) => unsupported(c, decl.name, 'destructuring'),
	field: () => undefined,
	assignField: () => false,
	nullTest: () => undefined,
	condition: () => undefined,
	reference: () => undefined,
	memoryOptions: () => undefined,
	memoryUse: (c, call) => unsupported(c, call, 'memory'),
	declaredConst: (c, _list, decl) => unsupported(c, decl, '`declare const`'),
	finish() {},
}

/** @param {ts.Node} node */
export function literalOf(node) {
	let negative = false
	if (ts.isPrefixUnaryExpression(node)) {
		if (node.operator !== SyntaxKind.MinusToken) return
		negative = true
		node = node.operand
	}
	if (ts.isNumericLiteral(node)) {
		const value = Number(node.text.replaceAll('_', ''))
		return /** @type {const} */ ({ kind: 'number', value: negative ? -value : value })
	}
	if (ts.isBigIntLiteral(node)) {
		const value = BigInt(node.text.replaceAll('_', '').replace(/n$/, ''))
		return /** @type {const} */ ({ kind: 'bigint', value: negative ? -value : value })
	}
}
