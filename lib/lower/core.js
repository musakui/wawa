import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { constShape, laneShapeNames, literals, namespaces } from '#/intrinsics.js'
import { isNullable, isRef, nonNull, wasmName } from '#/names.js'
import { reportOperator } from './hints.js'
import { rejectedSyntax } from './syntax.js'
import {
	DEFAULT_IMPORT_MODULE,
	INVALID,
	NO_V128_ACROSS,
	acrossJs,
	at,
	callKey,
	defaultHooks,
	diagnosticAt,
	functionDecl,
	funcName,
	isModuleLevel,
	literalOf,
	newFn,
	notWasm,
	reportAcross,
	symbolOf,
	typeList,
	typeName,
	typeOf,
	unsupported,
} from './context.js'

/** @import {Symbol} from 'typescript/unstable/sync' */
/** @import {ScalarType} from '../intrinsics' */
/**
 * @import {
 *   Diagnostic,
 *   Expr,
 *   Feature,
 *   Hooks,
 *   LowerContext,
 *   Module,
 *   Param,
 *   Project,
 *   Stmt,
 *   ValidExpr,
 *   ValType
 * } from '../types'
 */

/**
 * Lower every `.wa.ts` source in a project to IR, one module per file. Anything that cannot be
 * translated is reported and lowered to `invalid`, so one run reports every problem. Callers must
 * not print a module if any diagnostic was reported.
 *
 * @param {Project} project
 * @param {Feature[]} [features] The parts of the language that are on
 */
export const lower = (project, features = []) => {
	for (const { name, requires = [] } of features) {
		for (const need of requires) {
			if (!features.some((f) => f.name === need)) throw new Error(`'${name}' needs '${need}'`)
		}
	}
	/** @type {LowerContext['expressions']} */
	const expressions = new Map(features.flatMap((f) => f.expressions ?? []))
	/** @type {LowerContext['statements']} */
	const statements = new Map(features.flatMap((f) => f.statements ?? []))
	/** @type {LowerContext['declarations']} */
	const topLevelKinds = new Map(features.flatMap((f) => f.declarations ?? []))
	/** @type {LowerContext['calls']} */
	const calls = new Map(features.flatMap((f) => f.calls ?? []))
	/** @type {Hooks} */
	const hooks = Object.assign({}, defaultHooks, ...features.map((f) => f.hooks))

	/** @type {Diagnostic[]} */
	const diagnostics = []
	/** @type {{ fileName: string; module: Module }[]} */
	const modules = []

	for (const fileName of project.sourceFiles) {
		const file = project.program.getSourceFile(fileName)
		if (!file) continue
		const first = diagnostics.length
		const rejected = rejectedSyntax(file)
		/** @type {LowerContext} */
		const c = {
			// the module is defined only when asked, so `typeOf` can refer to it
			project: { ...project, typeOf: (n) => typeOf(c, project, n) },
			file,
			module: {
				structs: [],
				sigs: [],
				refFuncs: [],
				imports: [],
				tags: [],
				memories: [],
				globals: [],
				funcs: [],
			},
			thunks: new Map(),
			importedFuncs: new Map(),
			structFields: new Map(),
			symbols: new Map(),
			types: new Map(),
			boxed: new Set(),
			loopVars: new Set(),
			initializing: new Set(),
			memoryUses: [],
			memoryRefs: [],
			rejected,
			expressions,
			statements,
			declarations: topLevelKinds,
			calls,
			hooks,
			report: (n, t) => (diagnostics.push(diagnosticAt(n, t)), INVALID),
		}
		for (const rejections of rejected.values()) {
			for (const { n, msg } of rejections) unsupported(c, n, msg)
		}
		for (const node of file.statements) topLevel(c, node)
		for (const declFileName of project.declarationFiles ?? []) {
			const declFile = project.program.getSourceFile(declFileName)
			if (declFile) lowerAmbient(c, declFile)
		}
		c.hooks.finish(c)
		modules.push({ fileName, module: c.module })
		// the syntax pass runs first, so put what it found where it is in the file
		diagnostics.push(...diagnostics.splice(first).toSorted((a, b) => a.pos - b.pos))
	}

	return { modules, diagnostics }
}

/**
 * One literal argument of a `const` call
 *
 * @param {LowerContext} c
 * @param {ts.Node} call
 * @param {ts.Node | undefined} arg
 * @param {string} name The class whose `const` this is, for messages
 * @param {ScalarType} type What the literal must be
 * @param {[bigint, bigint]} [lanes] A narrower range than `type` allows, for a narrow lane
 */
function literalArg(c, call, arg, name, type, lanes) {
	const literal = arg ? literalOf(arg) : undefined
	if (!arg || !literal) {
		c.report(arg ?? call, `${name}.const needs a numeric literal`)
		return
	}
	const lt = literals[type]
	if (literal.kind === 'bigint') {
		if (!lt.bigint) {
			c.report(arg, `${name}.const needs a number literal, not a bigint`)
			return
		}
	} else if (lt.integer) {
		if (!Number.isInteger(literal.value)) {
			c.report(arg, `${literal.value} is not an integer`)
			return
		}
		if (lt.bigint && !Number.isSafeInteger(literal.value)) {
			c.report(arg, `${arg.getText()} is not exact as a number; use a bigint literal (e.g. 10n)`)
			return
		}
	}
	const range = lanes ?? ('range' in lt ? lt.range : undefined)
	if (range) {
		const [min, max] = range
		const n = BigInt(literal.value)
		if (n < min || n > max) {
			c.report(arg, `${literal.value} is out of range for ${lanes ? name : type}`)
			return
		}
	}
	return lt.bigint ? BigInt(literal.value) : Number(literal.value)
}

/**
 * The class an intrinsic is called on, e.g. `i32x4` for `i32x4.add`. This is not the class that
 * declares it, since a lane shape inherits most of its instructions.
 *
 * @param {LowerContext} c
 * @param {ts.Node} callee
 */
function intrinsicOwner(c, callee) {
	if (!ts.isPropertyAccessExpression(callee)) return
	const owner = symbolOf(c, callee.expression)
	return owner && c.project.isIntrinsic(owner) ? owner.name : undefined
}

/**
 * An immediate argument, such as a lane index: an integer literal below `count`
 *
 * @param {LowerContext} c
 * @param {ts.Node} arg
 * @param {number} count
 */
function immediateArg(c, arg, count) {
	const value = c.project.numberLiteralOf(arg)
	if (value === undefined || !Number.isInteger(value)) {
		c.report(arg, 'this argument is encoded in the instruction, so it must be an integer literal')
		return
	}
	// TypeScript reports a value outside 0 to `count - 1`, since the parameter is a union of those
	return value >= 0 && value < count ? value : undefined
}

/**
 * Lower each node as a value. Every one is lowered, so each problem is reported, but the values are
 * returned only if all were valid.
 *
 * @param {LowerContext} c
 * @param {readonly ts.Node[]} nodes
 */
export function lowerAll(c, nodes) {
	/** @type {ValidExpr[]} */
	const values = []
	let ok = true
	for (const node of nodes) {
		const value = lowerValue(c, node)
		if (value.kind === 'invalid') ok = false
		else values.push(value)
	}
	return ok ? values : undefined
}

/**
 * `i32.const(1)`, `i8x16.const(...)`: the literals become the constant
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {ts.Expression} callee
 * @returns {Expr}
 */
function lowerConstCall(c, node, callee) {
	const owner = intrinsicOwner(c, callee)
	if (!owner) return INVALID

	const shape = constShape(owner)
	if (!shape) return c.report(node, `${owner}.const is not supported`)

	/** @type {(number | bigint)[]} */
	const lanes = []

	let ok = true
	for (let i = 0; i < shape.count; i++) {
		const v = literalArg(c, node, node.arguments[i], owner, shape.lane, shape.range)
		if (v === undefined) ok = false
		else lanes.push(v)
	}
	if (!ok) return INVALID

	const laneShape = laneShapeNames.find((s) => s === owner)
	return laneShape
		? { kind: 'v128const', type: ['v128'], shape: laneShape, lanes }
		: { kind: 'const', type: [shape.lane], value: lanes[0] }
}

/**
 * A call of an instruction other than `const`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {ts.Expression} callee
 * @param {Symbol | undefined} symbol
 * @returns {Expr}
 */
function lowerIntrinsicCall(c, node, callee, symbol) {
	/** @type {Expr[]} */
	const args = []
	const owner = intrinsicOwner(c, callee)
	const ns = namespaces.find((n) => n === owner)
	const instruction =
		ns && symbol && Object.hasOwn(c.project.instructions[ns], symbol.name)
			? c.project.instructions[ns][symbol.name]
			: undefined
	if (!instruction) {
		lowerAll(c, node.arguments)
		return c.report(node, `unknown intrinsic '${callee.getText()}'`)
	}

	/** @type {string[]} */
	let mem = []
	/** @type {string[]} */
	let attrs = []
	/** @type {number[]} */
	const imms = []
	let ok = true
	node.arguments.forEach((arg, i) => {
		const param = instruction.params[i]
		if (typeof param === 'object' && param.kind === 'immediate') {
			const imm = immediateArg(c, arg, param.count)
			if (imm === undefined) ok = false
			else imms.push(imm)
		} else if (typeof param === 'object') {
			const parsed = c.hooks.memoryOptions(c, arg, param)
			if (parsed) ({ attrs, mem } = parsed)
			else ok = false
		} else {
			const a = lowerValue(c, arg)
			if (a.kind === 'invalid') ok = false
			else args.push(a)
		}
	})
	if (instruction.memory) c.hooks.memoryUse(c, node)
	if (!ok) return INVALID
	return {
		kind: 'op',
		type: typeList(instruction.result),
		op: `${ns}.${symbol?.name}`,
		mem,
		attrs,
		imms,
		args,
	}
}

/**
 * What a feature does with a call, if the call is of a static that one gives a meaning to
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
function callForm(c, call) {
	const key = callKey(c, call)
	return key ? c.calls.get(key) : undefined
}

/**
 * Direct calls only: intrinsics, and functions declared in our sources.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
export function lowerCall(c, node) {
	const form = callForm(c, node)
	if (form?.value) return form.value(c, node)
	if (node.typeArguments) return unsupported(c, node, 'explicit type arguments')

	const callee = node.expression
	const symbol =
		ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee)
			? symbolOf(c, callee)
			: undefined

	if (symbol?.name === 'const' && c.project.isIntrinsic(symbol)) {
		return lowerConstCall(c, node, callee)
	}
	if (c.project.isIntrinsic(symbol)) return lowerIntrinsicCall(c, node, callee, symbol)

	if (symbol?.declarations.some((d) => d.kind === SyntaxKind.FunctionDeclaration)) {
		const args = lowerAll(c, node.arguments)
		const decl = functionDecl(symbol)
		if (!decl) return INVALID
		let targetName
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			targetName = c.importedFuncs.get(decl)
			if (!targetName) return unsupported(c, node, 'calling functions from other files')
		} else {
			targetName = funcName(decl)
		}
		if (!args) return INVALID
		return {
			kind: 'call',
			type: c.hooks.tupleResults(c, decl) ?? typeList(c.project.typeOf(node)),
			func: targetName,
			args,
		}
	}

	const call = c.hooks.indirectCall(c, node)
	if (call) return call

	lowerAll(c, node.arguments)
	return c.report(node, 'only intrinsics, declared functions and function values can be called')
}

/**
 * A name used as a value (not as a callee)
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
function lowerReference(c, node) {
	if (ts.isPropertyAccessExpression(node)) {
		const field = c.hooks.field(c, node)
		if (field) return field
	}

	const symbol = symbolOf(c, node)
	if (c.project.isIntrinsic(symbol)) return c.report(node, 'intrinsics can only be called directly')

	if (symbol?.declarations.some((d) => d.kind === SyntaxKind.FunctionDeclaration)) {
		const decl = functionDecl(symbol)
		if (!decl) return INVALID
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			return unsupported(c, node, 'using functions from other files')
		}
		return c.hooks.functionValue(c, decl, node)
	}

	if (ts.isPropertyAccessExpression(node)) return unsupported(c, node, 'property access')

	if (!symbol) return c.report(node, `cannot resolve '${node.getText()}'`)

	const special = c.hooks.reference(c, node, symbol)
	if (special) return special

	const type = typeList(c.project.typeOf(node))
	const ref = c.fn ? c.hooks.resolve(c, c.fn, symbol.id, node) : undefined
	if (ref?.kind === 'unusable') return INVALID
	if (ref) {
		const get = c.hooks.read(ref)
		const declared = get.type[0]
		// a use TypeScript has narrowed to non-null needs the reference to be non-null as well
		if (isRef(type[0]) && !isNullable(type[0]) && isNullable(declared)) {
			return { kind: 'op', type, op: 'ref.as_non_null', args: [get] }
		}
		// a use narrowed to `null` has no type of its own, but the variable still has
		return type.length ? { ...get, type } : get
	}

	const decl = symbol.valueDeclaration?.resolve()
	if (decl && ts.isVariableDeclaration(decl) && isModuleLevel(decl) && ts.isIdentifier(decl.name)) {
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			return unsupported(c, node, 'using values from other files')
		}
		return { kind: 'global', type, name: wasmName(decl.name.text) }
	}
	return c.report(node, `cannot resolve '${node.getText()}' to a local or a module-level value`)
}

/**
 * Structure only. Whether the result is a WASM value is checked by `lowerValue`.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
const lowerExpr = (c, node) => at(lowerForm(c, node), node)

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
function lowerForm(c, node) {
	if (c.rejected.has(node)) return INVALID
	if (ts.isParenthesizedExpression(node)) return lowerExpr(c, node.expression)
	const feature = c.expressions.get(node.kind)
	if (feature) return feature(c, node)
	if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) return lowerReference(c, node)
	if (ts.isCallExpression(node)) return lowerCall(c, node)
	if (ts.isBinaryExpression(node)) {
		const { kind } = node.operatorToken
		if (kind === SyntaxKind.EqualsToken) {
			return c.report(node, 'an assignment can only be used as a statement')
		}
		return reportOperator(c, node)
	}
	if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) {
		return c.report(node, 'a bare literal is not a WASM value; wrap it, e.g. i32.const(1)')
	}
	if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
		if (literalOf(node)) {
			return c.report(node, 'a bare literal is not a WASM value; wrap it, e.g. i32.const(-1)')
		}
		return c.report(
			node,
			`unsupported operator '${ts.tokenToString(node.operator)}'; use an intrinsic`,
		)
	}
	return unsupported(c, node)
}

/**
 * An expression whose result must be a WASM value
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
export function lowerValue(c, node) {
	const e = lowerExpr(c, node)
	if (e.kind === 'invalid') return e
	if (e.type.length > 1) {
		return c.report(node, 'a tuple is not a value; destructure it, e.g. `const [a, b] = f()`')
	}
	// `null` takes its type from where it is used, so TypeScript's own type for it is no help.
	// A local that was narrowed to `null` is the same, and has the type it was declared with.
	if (e.kind === 'null' || (e.kind === 'local' && isNullable(e.type[0]))) return e
	const type = c.project.typeOf(node)
	if (type === 'void') return c.report(node, 'a void call has no value')
	if (!type) return notWasm(c, node)
	return e
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export function lowerCondition(c, node) {
	const hooked = c.hooks.nullTest(c, node) ?? c.hooks.condition(c, node)
	const e = hooked ? at(hooked, node) : lowerValue(c, node)
	if (e.kind === 'invalid') return e
	const type = e.type[0]
	if (type !== 'i32') return c.report(node, `condition must be i32, got ${type}`)
	return e
}

const NOT_ASSIGNABLE = 'only local variables and parameters can be assigned'

/**
 * `target = value`, where the target is a struct field, a local, a parameter or a global
 *
 * @param {LowerContext} c
 * @param {ts.BinaryExpression} node
 * @param {Stmt[]} out
 */
function lowerAssign(c, node, out) {
	const { left, right } = node
	if (ts.isPropertyAccessExpression(left) && c.hooks.assignField(c, left, right, out)) return
	if (!ts.isIdentifier(left)) {
		c.report(left, NOT_ASSIGNABLE)
		return
	}
	const value = lowerValue(c, right)
	const symbol = symbolOf(c, left)
	const ref = symbol && c.fn ? c.hooks.resolve(c, c.fn, symbol.id, left) : undefined
	if (ref) {
		if (ref.kind !== 'unusable' && value.kind !== 'invalid') {
			c.hooks.write(c, ref, value, left, out)
		}
		return
	}
	const target = lowerReference(c, left)
	if (value.kind === 'invalid') return
	if (target.kind === 'local' || target.kind === 'global') {
		out.push({ kind: 'set', scope: target.kind, name: target.name, value })
	} else if (target.kind !== 'invalid') {
		c.report(left, NOT_ASSIGNABLE)
	}
}

/**
 * Expressions used for effect only: calls and assignments
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
export function lowerEffect(c, node, out) {
	if (ts.isCallExpression(node)) {
		const effect = callForm(c, node)?.effect
		if (effect) {
			effect(c, node, out)
		} else {
			const e = lowerCall(c, node)
			if (e.kind !== 'invalid') out.push({ kind: 'expr', expr: e })
		}
	} else if (ts.isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken) {
		lowerAssign(c, node, out)
	} else if (
		ts.isBinaryExpression(node) ||
		ts.isPrefixUnaryExpression(node) ||
		ts.isPostfixUnaryExpression(node)
	) {
		lowerExpr(c, node)
	} else {
		c.report(node, 'only calls and assignments can be used as statements')
	}
}

/**
 * Checks shared by locals and module-level values; `each` applies the initializer rule.
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {(decl: ts.VariableDeclaration, name: ts.Identifier) => void} each
 * @param {(decl: ts.VariableDeclaration, pattern: ts.ArrayBindingPattern) => void} [pattern] Array
 *   destructuring, where it is allowed
 */
function declarations(c, list, each, pattern) {
	for (const decl of list.declarations) {
		if (ts.isIdentifier(decl.name)) {
			each(decl, decl.name)
		} else if (pattern && ts.isArrayBindingPattern(decl.name)) {
			pattern(decl, decl.name)
		} else {
			unsupported(c, decl.name, 'destructuring')
		}
	}
}

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {Stmt[]} out
 */
export function lowerVariables(c, list, out) {
	declarations(
		c,
		list,
		(decl, name) => {
			const type = c.project.typeOf(name)
			const local = c.hooks.declare(c, name, typeList(type)[0] ?? 'i32', false)
			if (!decl.initializer) {
				c.report(decl, 'a variable needs an initializer')
				return
			}
			const id = symbolOf(c, name)?.id
			if (id !== undefined) c.initializing.add(id)
			const value = lowerValue(c, decl.initializer)
			if (id !== undefined) c.initializing.delete(id)
			if (value.kind === 'invalid') return
			if (!type) {
				notWasm(c, decl, typeName(c, name))
				return
			}
			if (!local) return
			const box = local.box
			out.push({
				kind: 'set',
				scope: 'local',
				name: local.name,
				value: box
					? { kind: 'struct.new', type: [local.type], struct: box.struct, args: [value] }
					: value,
			})
		},
		(decl, pattern) => c.hooks.destructure(c, decl, pattern, out),
	)
}

/**
 * A statement lowered into a body of its own
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export function lowerBlock(c, node) {
	/** @type {Stmt[]} */
	const body = []
	lowerStatement(c, node, body)
	return body
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Stmt[]} out
 */
export function lowerStatement(c, node, out) {
	const fn = c.fn
	if (!fn || c.rejected.has(node)) return
	if (ts.isBlock(node)) {
		for (const s of node.statements) lowerStatement(c, s, out)
	} else if (ts.isEmptyStatement(node)) {
		// nothing to lower
	} else if (ts.isVariableStatement(node)) {
		lowerVariables(c, node.declarationList, out)
	} else if (ts.isExpressionStatement(node)) {
		lowerEffect(c, node.expression, out)
	} else if (ts.isReturnStatement(node)) {
		if (!node.expression) {
			fn.returns.push('void')
			out.push({ kind: 'return' })
		} else if (fn.tuple) {
			const value = c.hooks.tupleReturn(c, node.expression)
			if (value.kind !== 'invalid') out.push({ kind: 'return', value })
		} else if (ts.isArrayLiteralExpression(node.expression)) {
			c.report(
				node.expression,
				'returning several values needs a tuple return type, e.g. `(): [i32, i32]`',
			)
		} else {
			const value = lowerValue(c, node.expression)
			if (value.kind === 'invalid') return
			fn.returns.push(value.type[0])
			out.push({ kind: 'return', value })
		}
	} else if (ts.isIfStatement(node)) {
		const cond = lowerCondition(c, node.expression)
		const consequent = lowerBlock(c, node.thenStatement)
		const alternate = node.elseStatement ? lowerBlock(c, node.elseStatement) : []
		if (cond.kind !== 'invalid') out.push({ kind: 'if', cond, consequent, alternate })
	} else {
		const feature = c.statements.get(node.kind)
		if (feature) feature(c, node, out)
		else unsupported(c, node)
	}
}

/**
 * Declare the parameters of a function as locals, reporting the ones that cannot be lowered.
 *
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression} node
 * @param {(param: ts.ParameterDeclaration, type: ValType | undefined) => void} check Reports what
 *   is wrong with a plain parameter, given its WASM type if it has one
 */
export function lowerParams(c, node, check) {
	/** @type {Param[]} */
	const params = []
	for (const param of node.parameters) {
		const wasmType = typeList(c.project.typeOf(param.name))[0]
		// the syntax pass has reported the parameters that are not a plain `name: Type`
		if (!c.rejected.has(param)) check(param, wasmType)
		// declare it even when invalid, so uses of it do not report again
		if (ts.isIdentifier(param.name)) {
			const info = c.hooks.declare(c, param.name, wasmType ?? 'i32', true)
			if (info) params.push({ name: info.name, type: info.type })
		}
	}
	return params
}

/**
 * TS has checked that every path returns, but WASM still wants the stack to be valid at the end
 *
 * @param {Stmt[]} body
 * @param {ValType[]} results
 */
export function endBody(body, results) {
	if (results.length && body.at(-1)?.kind !== 'return') body.push({ kind: 'unreachable' })
}

/**
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration} node
 * @param {string} [namespace] The `declare namespace` this is declared in, if any
 */
function lowerFunction(c, node, namespace) {
	const exported = ts.hasModifier(node, SyntaxKind.ExportKeyword)
	// exports and imports are the functions JS can see
	const visibleToJs = exported || !node.body

	c.hooks.analyze(c, node)
	c.fn = newFn(node.name ? funcName(node) : '$anonymous')
	const fn = c.fn
	const tuple = c.hooks.tupleResults(c, node, true)
	fn.tuple = tuple

	const params = lowerParams(c, node, (param, wasmType) => {
		if (!param.type) {
			c.report(param, `parameter '${param.name.getText()}' needs a type annotation`)
		} else if (!wasmType) {
			notWasm(c, param, typeName(c, param.name))
		} else if (visibleToJs) {
			reportAcross(c, param, wasmType)
		}
	})

	const declared = node.type && !tuple ? c.project.typeOf(node.type) : undefined
	if (tuple) {
		if (visibleToJs)
			reportAcross(
				c,
				node.type ?? node,
				tuple.find((t) => acrossJs(c, t)),
			)
	} else if (node.type && ts.isArrayTypeNode(node.type)) {
		c.report(
			node.type,
			'arrays are not supported; to return several values use a tuple, e.g. [i32, i32]',
		)
	} else if (node.type && !declared) {
		c.report(node.type, `return type '${typeName(c, node.type)}' is not a WASM type`)
	} else if (node.type && visibleToJs) {
		reportAcross(c, node.type, declared)
	}

	if (!node.body) {
		c.fn = undefined
		if (!node.type) c.report(node, 'a declared function needs an explicit return type')
		if (!node.name) return
		c.module.imports.push({
			module: namespace ?? DEFAULT_IMPORT_MODULE,
			field: node.name.text,
			name: funcName(node),
			params: params.map((p) => p.type),
			results: tuple ?? typeList(declared),
			node,
		})
		return
	}

	const body = lowerBlock(c, node.body)
	c.fn = undefined

	const types = [...new Set(fn.returns)]
	const first = types[0]
	const sameRef =
		types.length > 1 &&
		isRef(first) &&
		types.every((t) => isRef(t) && nonNull(t) === nonNull(first))
	const inferred = sameRef ? (types.find(isNullable) ?? first) : first
	if (types.length > 1 && !sameRef) {
		c.report(
			node.name ?? node,
			`all return statements must have the same WASM type (found ${types.join(', ')})`,
		)
	} else if (!node.type && visibleToJs) {
		reportAcross(c, node.name ?? node, inferred)
	}

	if (!node.name) return
	const results = tuple ?? typeList(declared ?? inferred)
	endBody(body, results)

	c.module.funcs.push({
		name: funcName(node),
		exported: exported ? node.name.text : undefined,
		params,
		results,
		locals: fn.locals,
		body: [...fn.prologue, ...body],
		node,
	})
}

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {boolean} exported
 * @param {boolean} [declared] Whether this is `declare const`
 * @param {string} [namespace] The `declare namespace` it is in, which is the import's module
 */
function lowerGlobals(c, list, exported, declared = false, namespace) {
	declarations(c, list, (decl, name) => {
		const n = decl.initializer
		if (declared) {
			c.hooks.declaredConst(c, list, decl, name, exported, namespace)
			return
		}
		const global = n && ts.isCallExpression(n) ? callForm(c, n)?.global : undefined
		if (global) {
			global(c, list, decl, name, exported)
			return
		}
		if (n?.kind === SyntaxKind.NullKeyword) {
			const init = lowerExpr(c, n)
			if (init.kind === 'invalid') return
			c.module.globals.push({
				name: wasmName(name.text),
				type: init.type[0],
				mutable: !(list.flags & ts.NodeFlags.Const),
				exported: exported ? name.text : undefined,
				init,
				node: decl,
			})
			return
		}
		if (!n || !ts.isCallExpression(n) || !c.project.isConst(symbolOf(c, n.expression))) {
			c.report(
				n ?? decl,
				'module-level values must be initialized with a constant, e.g. i32.const(1)',
			)
			return
		}
		const init = lowerCall(c, n)
		if (init.kind === 'invalid') return
		const type = init.type[0]
		if (exported && type === 'v128') {
			c.report(decl, NO_V128_ACROSS)
			return
		}
		c.module.globals.push({
			name: wasmName(name.text),
			type,
			mutable: !(list.flags & ts.NodeFlags.Const),
			exported: exported ? name.text : undefined,
			init,
			node: decl,
		})
	})
}

/**
 * Lower `import { a, b } from './other.wa.ts'` into WASM function imports.
 *
 * @param {LowerContext} c
 * @param {ts.ImportDeclaration} node
 */
function lowerImport(c, node) {
	if (!ts.isStringLiteral(node.moduleSpecifier) || !node.moduleSpecifier.text.endsWith('.wa.ts')) {
		unsupported(c, node, 'imports and re-exports between files')
		return
	}
	const clause = node.importClause
	if (
		!clause ||
		clause.phaseModifier ||
		clause.name ||
		!clause.namedBindings ||
		!ts.isNamedImports(clause.namedBindings)
	) {
		c.report(
			node,
			'only named value imports from `.wa.ts` files are supported, e.g. `import { fn } from "./mod.wa.ts"`',
		)
		return
	}
	const mod = node.moduleSpecifier.text
	const { checker } = c.project
	for (const spec of clause.namedBindings.elements) {
		const symbol = symbolOf(c, spec.name)
		const decl = symbol ? functionDecl(symbol) : undefined
		if (!decl || !decl.body || !ts.hasModifier(decl, SyntaxKind.ExportKeyword)) {
			c.report(spec, 'only exported functions from `.wa.ts` files can be imported')
			continue
		}
		const name = wasmName(spec.name.text)
		const field = (spec.propertyName ?? spec.name).text
		const params = decl.parameters.map((p) => {
			const t = typeList(c.project.typeOf(p.name))[0] ?? 'i32'
			reportAcross(c, spec, t)
			return t
		})
		const tuple = c.hooks.tupleResults(c, decl)
		let results = tuple
		if (!results) {
			const declType = checker.getTypeAtLocation(decl)
			const call = declType
				? checker.getSignaturesOfType(declType, ts.SignatureKind.Call)[0]
				: undefined
			const ret = call ? c.project.wasmTypeOf(checker.getReturnTypeOfSignature(call)) : undefined
			results = ret && ret !== 'void' ? [ret] : []
		}
		for (const r of results) reportAcross(c, spec, r)
		c.importedFuncs.set(decl, name)
		c.module.imports.push({
			module: mod,
			field,
			name,
			params,
			results,
			node: spec,
		})
	}
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function topLevel(c, node) {
	if (ts.isImportDeclaration(node)) {
		lowerImport(c, node)
	} else if (ts.isFunctionDeclaration(node)) {
		// even when the syntax pass rejected it, so that uses of it resolve
		lowerFunction(c, node)
	} else if (c.rejected.has(node)) {
		// already reported
	} else if (c.declarations.has(node.kind)) {
		c.declarations.get(node.kind)?.(c, node)
	} else if (ts.isVariableStatement(node)) {
		lowerGlobals(
			c,
			node.declarationList,
			ts.hasModifier(node, SyntaxKind.ExportKeyword),
			ts.hasModifier(node, SyntaxKind.DeclareKeyword),
		)
	} else if (ts.isEmptyStatement(node) || ts.isTypeAliasDeclaration(node)) {
		// nothing to lower; a type alias is only read where the checker resolves it
	} else if (ts.isModuleDeclaration(node)) {
		const { body } = node
		if (
			!ts.hasModifier(node, SyntaxKind.DeclareKeyword) ||
			!ts.isIdentifier(node.name) ||
			!body ||
			!ts.isModuleBlock(body)
		) {
			c.report(node, 'only `declare namespace Name { function ... }` is supported')
			return
		}
		for (const member of body.statements) {
			if (ts.isFunctionDeclaration(member)) {
				lowerFunction(c, member, node.name.text)
			} else if (ts.isVariableStatement(member)) {
				lowerGlobals(c, member.declarationList, false, true, node.name.text)
			} else {
				c.report(member, 'a declared namespace may only contain function declarations and memories')
			}
		}
	} else {
		unsupported(c, node)
	}
}

/**
 * Lower ambient memory declarations from project `.d.ts` files.
 *
 * @param {LowerContext} c
 * @param {ts.SourceFile} file
 */
function lowerAmbient(c, file) {
	for (const node of file.statements) {
		if (ts.isVariableStatement(node) && ts.hasModifier(node, SyntaxKind.DeclareKeyword)) {
			lowerGlobals(c, node.declarationList, false, true)
		} else if (
			ts.isModuleDeclaration(node) &&
			ts.hasModifier(node, SyntaxKind.DeclareKeyword) &&
			ts.isIdentifier(node.name) &&
			node.body &&
			ts.isModuleBlock(node.body)
		) {
			for (const member of node.body.statements) {
				if (ts.isVariableStatement(member)) {
					lowerGlobals(c, member.declarationList, false, true, node.name.text)
				}
			}
		}
	}
}
