import * as ts from '#/ts/adapter.js'
import { isValue, mangle, wasmName } from '#/names.js'
import { isAssignable, isHeapSubtype, isNullable, isRef, nonNull } from '#/refs.js'

/**
 * @import {
 *   ArgKind,
 *   ArgKinds,
 *   CallForm,
 *   Diagnostic,
 *   Expr,
 *   Feature,
 *   FnState,
 *   Hooks,
 *   Invalid,
 *   LocalInfo,
 *   LowerContext,
 *   Project,
 *   RefType,
 *   Stmt,
 *   ValidExpr,
 *   ValOrVoid,
 *   ValType
 * } from '#/types.d.ts'
 */

/** @typedef {typeof packedNames} PackedDef */
/** @typedef {PackedDef[keyof PackedDef]['storage']} PackedType */

const packedNames = /** @type {const} */ ({
	u8: { storage: 'i8', sign: 'u' },
	s8: { storage: 'i8', sign: 's' },
	u16: { storage: 'i16', sign: 'u' },
	s16: { storage: 'i16', sign: 's' },
})

/**
 * The packed type a written type is, if it is one: `u8`, `s8`, `u16` or `s16`.
 *
 * @param {LowerContext} c
 * @param {ts.TypeNode} [node]
 */
export function packedOf(c, node) {
	if (!node || !ts.isTypeReferenceNode(node)) return
	const sym = symbolOf(c, node.typeName)
	if (!sym || !c.project.isIntrinsic(sym)) return
	return packedNames[/** @type {keyof PackedDef} */ (sym.name)]
}

/** Module name for what a top-level `declare` imports */
export const DEFAULT_IMPORT_MODULE = 'env'

/** @type {Invalid} */
export const INVALID = Object.freeze({ kind: 'invalid' })

/**
 * @param {ValType[]} type
 * @param {string} name
 * @param {Expr[]} args
 * @param {string[]} names
 * @returns {ValidExpr & { kind: 'op' }}
 */
export const raw = (type, name, args, names) => ({
	kind: 'op',
	type,
	op: name,
	names,
	args,
})

/**
 * An instruction. `names` are what is written between its name and its operands, in order.
 *
 * @param {ValType[]} type What it leaves on the stack: nothing for an instruction that writes
 * @param {string} name
 * @param {Expr[]} [args]
 * @param {string[]} [names]
 * @returns {Expr}
 */
export const op = (type, name, args, names) => raw(type, name, args ?? [], names ?? [])

/**
 * A number, such as `i32.const 10`
 *
 * @param {ValType} type
 * @param {number | bigint} value
 */
export const constant = (type, value) => ({
	...op([type], `${type}.const`),
	imms: [value],
	constant: true,
})

/**
 * A `v128.const`, with the shape of its lanes: `i32x4`
 *
 * @param {string} shape
 * @param {(number | bigint)[]} lanes
 */
export const vector = (shape, lanes) => ({
	...op(['v128'], 'v128.const'),
	attrs: [shape],
	imms: lanes,
	constant: true,
})

/**
 * The number an expression is, if it is only a number
 *
 * @param {Expr} e
 */
export function constantOf(e) {
	if (e.kind === 'op' && e.op.endsWith('.const') && e.op !== 'v128.const') return e.imms?.[0]
}

/**
 * @param {ValType} type
 * @param {string} name
 */
export const getLocal = (type, name) => op([type], 'local.get', [], [name])

/**
 * The statement that assigns a local or a global
 *
 * @param {'local' | 'global'} scope
 * @param {string} name
 * @param {Expr} value
 * @param {ts.Node} [node] The source of the assignment, when there is one
 */
export const setVar = (scope, name, value, node) => {
	const set = raw([], `${scope}.set`, [value], [name])
	return /** @type {Stmt} */ ({ kind: 'expr', expr: node ? { ...set, node } : set })
}

/**
 * The local or global an expression reads, if it is only that
 *
 * @param {Expr} e
 * @returns {{ scope: 'local' | 'global'; name: string } | undefined}
 */
export function variableOf(e) {
	if (e.kind !== 'op' || !e.names?.length) return
	if (e.op === 'local.get') return { scope: 'local', name: e.names[0] }
	if (e.op === 'global.get') return { scope: 'global', name: e.names[0] }
}

/**
 * An expression that remembers the source it came from.
 *
 * @param {Expr} e
 * @param {ts.Node} node
 */
export const at = (e, node) => (e.kind === 'invalid' || e.node ? e : { ...e, node })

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
 * What a variable declaration is in: a source file, a function body or a namespace block
 *
 * @param {ts.Node} decl
 */
export const containerOf = (decl) => decl.parent.parent.parent

/**
 * Whether a variable declaration is at module level
 *
 * @param {ts.Node} decl
 */
export const isModuleLevel = (decl) => ts.isSourceFile(containerOf(decl))

/**
 * The name of each syntax kind. A number can have more names, e.g. `FirstLiteralToken` and the
 * markers are declared after the kinds, so the first name is the real one.
 *
 * @type {Map<number, string>}
 */
const kindNames = new Map()
for (const [name, value] of Object.entries(ts.SyntaxKind)) {
	if (typeof value === 'number' && !kindNames.has(value)) kindNames.set(value, name)
}

/** @param {ts.Node} n */
const kindName = (n) => kindNames.get(n.kind) ?? String(n.kind)

/**
 * @param {LowerContext} c
 * @param {ts.Node} n
 * @param {string} [msg]
 */
export const unsupported = (c, n, msg) => c.report(n, `unsupported syntax: ${msg ?? kindName(n)}`)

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
 * @param {ValOrVoid} [type]
 */
export const sigOf = (c, type) => (isValue(type) ? c.project.signatures.get(type) : undefined)

/**
 * The WASM type of a node, which the checker only needs to be asked once
 *
 * @param {LowerContext} c
 * @param {Project} project
 * @param {ts.Node} node
 */
export function typeOf(c, project, node) {
	if (!c.types.has(node)) c.types.set(node, project.typeOf(node))
	return c.types.get(node)
}

/** @param {ValOrVoid} [type] */
export const typeList = (type) => (isValue(type) ? [type] : [])

/**
 * The WAT name of a defined type in the module being lowered
 *
 * @param {LowerContext} c
 * @param {RefType} id
 */
export const heapNameIn = (c, id) => c.module.heapNames?.get(nonNull(id)) ?? c.project.heapName(id)

/**
 * A type as a diagnostic spells it: a reference by its name, not its opaque identity
 *
 * @param {LowerContext} c
 * @param {ValType} type
 */
export const showType = (c, type) =>
	isRef(type) ? `${c.project.heapName(type)}${isNullable(type) ? '?' : ''}` : type

/**
 * Whether a reference of type `a` can be used where `b` is wanted, ignoring nullability.
 *
 * @param {LowerContext} c
 * @param {ValType} a
 * @param {ValType} b
 */
export const isSubtype = (c, a, b) => isHeapSubtype(nonNull(a), nonNull(b), c.project.defined)

/**
 * Whether a value of type `a` can be used where `b` is wanted.
 *
 * @param {LowerContext} c
 * @param {ValType} a
 * @param {ValType} b
 */
export const isAssignableTo = (c, a, b) => isAssignable(a, b, c.project.defined)

/**
 * Whether two lowered references are the same. They may differ in nullability.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Expr} left
 * @param {Expr} right
 */
export function sameRef(c, node, left, right) {
	if (left.kind === 'invalid') return left
	if (right.kind === 'invalid') return right
	// one has to be the other, or extend it
	const [l] = left.type
	const [r] = right.type
	if (!isSubtype(c, l, r) && !isSubtype(c, r, l)) {
		return c.report(node, 'a comparison needs the same type on both sides')
	}
	return op(['i32'], 'ref.eq', [left, right])
}

/**
 * A reference without the `ref.as_non_null` that narrowing added. The struct and array instructions
 * take a nullable reference and trap on null themselves.
 *
 * @param {Expr} e
 */
export const bare = (e) => (e.kind === 'op' && e.op === 'ref.as_non_null' ? e.args[0] : e)

/**
 * The types of a tuple type node, and what is wrong with them.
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
		if (!isValue(wasm)) {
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
export function symbolOf(c, n) {
	if (!c.symbols.has(n)) {
		const { checker } = c.project
		// in `{ x }` the name is the property, and the value it stands for is another symbol
		let sym = ts.isShorthandPropertyAssignment(n.parent)
			? checker.getShorthandAssignmentValueSymbol(n.parent)
			: checker.getSymbolAtLocation(ts.isPropertyAccessExpression(n) ? n.name : n)
		if (sym && sym.flags & ts.SymbolFlags.Alias) {
			sym = c.project.checker.getAliasedSymbol(sym)
		}
		c.symbols.set(n, sym)
	}
	return c.symbols.get(n)
}

/**
 * If `call` resolves to an intrinsic declaration.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
export function intrinsicCall(c, call) {
	if (!c.intrinsics.has(call)) c.intrinsics.set(call, resolveIntrinsic(c, call))
	return c.intrinsics.get(call)
}

/**
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
function resolveIntrinsic(c, call) {
	const handle = c.project.checker.getResolvedSignature(call)?.declaration
	if (!handle || !ts.isIntrinsicFile(handle.path)) return
	const decl = handle.resolve()
	if (!decl) return
	const name = nodeName(decl)
	if (!name) return
	const parent =
		ts.isModuleBlock(decl.parent) || ts.isTypeLiteralNode(decl.parent)
			? decl.parent.parent
			: decl.parent
	const owner = ts.isPropertyAccessExpression(call.expression)
		? symbolOf(c, call.expression.expression)?.name
		: parent
			? nodeName(parent)
			: undefined
	const literal = owner ? c.project.literals[owner] : undefined
	return { owner, name, literal: literal?.name === name ? literal : undefined }
}

/**
 * Which static a call is, as `Class.method`, if it is a call of an intrinsic one
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
export function callKey(c, call) {
	const intrinsic = intrinsicCall(c, call)
	return intrinsic?.owner ? `${intrinsic.owner}.${intrinsic.name}` : undefined
}

/**
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 * @param {string} [name] What the variable is called, if there is one
 */
export function importSource(c, call, name) {
	/** @type {string[]} */
	const given = []
	for (const arg of call.arguments) {
		if (!ts.isStringLiteral(arg) && !ts.isNoSubstitutionTemplateLiteral(arg)) {
			c.report(arg, 'the module and field of an import must be string literals')
			return
		}
		given.push(arg.text)
	}
	const field = given[1] ?? name
	if (!field) {
		c.report(call, 'an import with no variable needs its module and field')
		return
	}
	return { module: given[0] ?? DEFAULT_IMPORT_MODULE, field }
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report that the limits are missing
 * @param {ts.TypeNode | undefined} arg The type argument
 * @param {object} bound
 * @param {number} bound.most The largest `min` or `max`
 * @param {string} bound.unit What they count, in the plural
 * @param {string} bound.what What has them, to say it needs them
 */
export function parseLimits(c, node, arg, { most, unit, what }) {
	const type = arg && c.project.checker.getTypeFromTypeNode(arg)
	if (!arg || !type) {
		c.report(node, `${what} needs its limits`)
		return
	}

	/** @type {{ min?: number; max?: number }} */
	const limits = {}
	let ok = true
	for (const key of /** @type {const} */ (['min', 'max'])) {
		const value = c.project.numberProperty(type, key)
		if (value === undefined) continue
		if (!Number.isInteger(value)) {
			c.report(arg, `'${key}' must be an integer literal, in ${unit}`)
			ok = false
		} else if (value < 0 || value > most) {
			c.report(arg, `'${key}' must be between 0 and ${most} ${unit}`)
			ok = false
		} else {
			limits[key] = value
		}
	}
	if (limits.min === undefined) return
	if (limits.max !== undefined && limits.max < limits.min) {
		c.report(arg, '`max` cannot be less than `min`')
		return
	}
	return ok ? { min: limits.min, max: limits.max } : undefined
}

/**
 * The declaration of a function a symbol names, preferring the one with a body
 *
 * @param {ts.Symbol} symbol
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
 * The variable declaration a symbol names, if the variable is named by a plain identifier
 *
 * @param {ts.Symbol} [symbol]
 */
export function variableDecl(symbol) {
	const decl = symbol?.valueDeclaration?.resolve()
	if (decl && ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name)) {
		return /** @type {ts.VariableDeclaration & { name: ts.Identifier }} */ (decl)
	}
}

/**
 * Report a declaration that is in another file
 *
 * @param {LowerContext} c
 * @param {ts.Node} decl
 * @param {ts.Node} node Where it is used
 * @param {string} what Names what is used, in the plural
 */
export function otherFile(c, decl, node, what) {
	if (decl.getSourceFile().fileName === c.file.fileName) return false
	unsupported(c, node, `using ${what} from other files`)
	return true
}

/**
 * Report a read of a segment that runs past its end, when the offset and the count are constants.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {{ length: number }} segment
 * @param {Expr} offset
 * @param {Expr} count
 * @param {number} [size] The bytes in each element counted
 */
export function fitsSegment(c, node, segment, offset, count, size = 1) {
	const start = constantOf(offset)
	const length = constantOf(count)
	if (start === undefined || length === undefined) return true
	const end = Number(start) + Number(length) * size
	if (end <= segment.length) return true
	c.report(node, `the segment has ${segment.length} bytes, and this reads up to byte ${end}`)
	return false
}

/**
 * What a function declaration is called in WAT.
 *
 * @param {ts.FunctionDeclaration} decl
 */
export function funcName(decl) {
	const name = decl.name?.text ?? ''
	return decl.body ? wasmName(name) : qualifiedName(decl.parent, name)
}

/**
 * What a call used as a value says, for a call that is only valid somewhere else
 *
 * @param {string} text
 * @returns {CallForm['value']}
 */
export const misuse = (text) => (c, call) => c.report(call, text)

/**
 * @param {string} name
 * @returns {FnState}
 */
export const newFn = (name) => ({
	name,
	byId: new Map(),
	taken: new Set(),
	locals: [],
	returns: [],
	loops: [],
	labels: 0,
})

/**
 * A unique name, suffixed if `base` is taken
 *
 * @param {FnState} fn
 * @param {string} base
 * @param {ValType} type
 */
export function takeName(fn, base, type) {
	let name = base
	for (let n = 1; fn.taken.has(name); n++) name = `${base}_${n}`
	fn.taken.add(name)
	return /** @type {LocalInfo} */ ({ name: wasmName(name), type })
}

/**
 * What a feature keeps while it lowers a file, made on first use. The feature is the key, so the
 * context does not have to know what any feature keeps.
 *
 * @template T
 * @param {LowerContext} c
 * @param {Feature} feature
 * @param {() => T} init
 */
export function stateOf(c, feature, init) {
	if (!c.state.has(feature)) c.state.set(feature, init())
	return /** @type {T} */ (c.state.get(feature))
}

/** @type {Hooks} */
export const defaultHooks = {
	finish() {},
	declare(c, id, type, isParam) {
		const fn = c.fn
		if (!fn) return
		const symbol = symbolOf(c, id)
		const info = takeName(fn, mangle(id.text), type)
		if (symbol) fn.byId.set(symbol.id, info)
		if (!isParam) fn.locals.push(info)
		return info
	},
	value: () => undefined,
	narrow: (c, node, e) => e,
	// without a hierarchy, two references join only when they are of the same type
	join: (c, a, b) => (nonNull(a) === nonNull(b) ? (isNullable(a) ? a : b) : undefined),
	field: () => undefined,
	assignField: () => false,
	reference: () => undefined,
	condition: () => undefined,
	commonType: () => undefined,
	tupleResults: () => undefined,
	destructure: (c, decl) => unsupported(c, decl.name, 'destructuring'),
	functionValue: (c, decl, node) => unsupported(c, node, 'function values'),
	indirectCall: () => undefined,
}

/**
 * Read an argument that is not a value, which the feature that owns its kind knows how to do
 *
 * @template {keyof ArgKinds} K
 * @param {LowerContext} c
 * @param {K} kind
 * @param {ts.Node} node
 * @param {ArgKinds[K]['spec']} spec
 * @returns {ArgKinds[K]['result'] | undefined}
 */
export function parseArg(c, kind, node, spec) {
	const impl = /** @type {ArgKind<K> | undefined} */ (c.args[kind])
	if (!impl) {
		unsupported(c, node, kind)
		return
	}
	return impl.parse(c, node, spec)
}

/**
 * The kind of argument that an intrinsic's declared parameter is, and what it asks of it
 *
 * @param {LowerContext} c
 * @param {{ name: string; typeArgs: number[][] }} param
 */
export function declaredArg(c, { name, typeArgs }) {
	for (const [k, impl] of Object.entries(c.args)) {
		const s = impl.declared[name]?.(typeArgs)
		if (!s) continue
		return { kind: /** @type {keyof ArgKinds} */ (k), spec: /** @type {never} */ (s) }
	}
}

/**
 * Say that an instruction with a kind of argument was called
 *
 * @param {LowerContext} c
 * @param {keyof ArgKinds} kind
 * @param {ts.CallExpression} call
 */
export function useArg(c, kind, call) {
	const impl = c.args[kind]
	if (!impl) {
		unsupported(c, call, kind)
		return
	}
	impl.use?.(c, call)
}

/** @param {ts.Node} node */
export function literalOf(node) {
	let negative = false
	if (ts.isPrefixUnaryExpression(node)) {
		if (node.operator !== ts.SyntaxKind.MinusToken) return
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

/** @param {ts.Node} node */
function nodeName(node) {
	const name = /** @type {{ name?: ts.Node }} */ (node).name
	return name && ts.isIdentifier(name) ? name.text : undefined
}

/**
 * A name in WAT, qualified as `Host.<name>` when it is declared in a `declare namespace`
 *
 * @param {ts.Node} container The node the declaration is in
 * @param {string} name
 */
export function qualifiedName(container, name) {
	const ns = ts.isModuleBlock(container) ? container.parent : undefined
	return wasmName(
		ns && ts.isModuleDeclaration(ns) && ts.isIdentifier(ns.name) ? `${ns.name.text}.${name}` : name,
	)
}
