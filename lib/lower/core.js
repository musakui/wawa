import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { heapNameTable } from '#/names.js'

import {
	DEFAULT_IMPORT_MODULE,
	INVALID,
	at,
	callKey,
	constant,
	declaredArg,
	diagnosticAt,
	functionDecl,
	funcName,
	getLocal,
	intrinsicCall,
	literalOf,
	newFn,
	notWasm,
	op,
	otherFile,
	parseArg,
	setVar,
	symbolOf,
	typeList,
	typeName,
	typeOf,
	unsupported,
	useArg,
	variableOf,
	vector,
} from './context.js'
import {
	checkRequires,
	collectArgs,
	collectHandlers,
	collectUnique,
	dispatch,
	mergeHooks,
} from './compose.js'

/**
 * @import {
 *   ArgKinds,
 *   ArgResult,
 *   Diagnostic,
 *   Expr,
 *   Feature,
 *   Hooks,
 *   Literal,
 *   LowerContext,
 *   Module,
 *   OwnedVariables,
 *   Param,
 *   Project,
 *   Stmt,
 *   ValidExpr,
 *   ValOrVoid,
 *   ValType
 * } from '#/types.d.ts'
 */

const NOT_ASSIGNABLE = 'only local variables and parameters can be assigned'

/**
 * Lower a `.wa.ts` source to IR
 *
 * @param {Project} project
 * @param {Feature[]} [features] Enabled features
 */
export function lower(project, features = []) {
	checkRequires(features)
	/** @type {LowerContext['expressions']} */
	const expressions = collectUnique(features, 'expressions')
	/** @type {LowerContext['statements']} */
	const statements = collectHandlers(features, 'statements')
	/** @type {LowerContext['declarations']} */
	const topLevelKinds = collectHandlers(features, 'declarations')

	/** @type {LowerContext['calls']} */
	const calls = collectUnique(features, 'calls')
	const args = collectArgs(features)

	/** @type {Hooks} */
	const hooks = mergeHooks(features)

	/** @type {Diagnostic[]} */
	const diagnostics = []
	/** @type {{ fileName: string; module: Module }[]} */
	const modules = []

	for (const fileName of project.sourceFiles) {
		const file = project.program.getSourceFile(fileName)
		if (!file) continue
		const first = diagnostics.length
		/** @type {LowerContext} */
		const c = {
			// the module is defined only when asked, so `typeOf` can refer to it
			project: { ...project, typeOf: (n) => typeOf(c, project, n) },
			file,
			args,
			calls,
			hooks,
			statements,
			expressions,
			state: new Map(),
			types: new Map(),
			symbols: new Map(),
			intrinsics: new Map(),
			declarations: topLevelKinds,
			report: (n, t) => (diagnostics.push(diagnosticAt(n, t)), INVALID),
			module: {
				funcs: [],
				imports: [],
				heapNames: heapNameTable(project.heapNames),
			},
		}
		// imports are hoisted, so a function can call what one brings in from above it
		const ordered = file.statements.toSorted((a, b) => {
			return Number(ts.isImportDeclaration(b)) - Number(ts.isImportDeclaration(a))
		})
		for (const node of ordered) topLevel(c, node)
		c.hooks.finish(c)
		modules.push({ fileName, module: c.module })
		diagnostics.push(...diagnostics.splice(first).toSorted((a, b) => a.pos - b.pos))
	}

	return { modules, diagnostics }
}

/**
 * Structure only. Whether the result is a WASM value is checked by `lowerValue`.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
export const lowerExpr = (c, node) => at(lowerForm(c, node), node)

/**
 * Lower each node as a value.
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
		// values are returned only if all were valid, but still proceed to lower all
		if (value.kind === 'invalid') {
			ok = false
		} else {
			values.push(value)
		}
	}
	return ok ? values : undefined
}

/**
 * Direct calls only: intrinsics, and functions declared in our sources.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
export function lowerCall(c, node) {
	if (node.questionDotToken) return unsupported(c, node, 'optional chaining')
	const form = callForm(c, node)
	if (form?.value) {
		const e = form.value(c, node)
		return form.constant && e.kind === 'op' ? { ...e, constant: true } : e
	}
	if (node.typeArguments) return unsupported(c, node, 'explicit type arguments')

	const intrinsic = intrinsicCall(c, node)
	if (intrinsic) {
		return intrinsic.literal
			? lowerConstCall(c, node, intrinsic.literal)
			: lowerIntrinsicCall(c, node, intrinsic)
	}

	const callee = node.expression
	const sym =
		ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee)
			? symbolOf(c, callee)
			: undefined

	if (sym?.declarations.some((d) => d.kind === SyntaxKind.FunctionDeclaration)) {
		const args = lowerAll(c, node.arguments)
		const decl = functionDecl(sym)
		if (!decl || !args) return INVALID
		let targetName
		if (decl.getSourceFile().fileName === c.file.fileName) {
			targetName = funcName(decl)
		} else {
			targetName = c.importedFuncs?.get(decl)
			if (!targetName) return unsupported(c, node, 'calling functions from other files')
		}
		const type = c.hooks.tupleResults(c, decl) ?? typeList(c.project.typeOf(node))
		return op(type, 'call', args, [targetName])
	}

	const indirect = c.hooks.indirectCall(c, node)
	if (indirect) return indirect

	lowerAll(c, node.arguments)
	return c.report(node, 'only intrinsics and functions can be called')
}

/**
 * An expression whose result must be a WASM value
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export function lowerValue(c, node) {
	return checkValue(c, node, lowerExpr(c, node))
}

/**
 * The checks that make an expression already lowered from `node` a value
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Expr} e
 */
export function checkValue(c, node, e) {
	if (e.kind === 'invalid') return e
	if (e.type.length > 1) return c.report(node, 'a tuple is not a value')
	const checked = c.hooks.value(c, node, e)
	if (checked) return checked
	const t = c.project.typeOf(node)
	if (t === 'void') return c.report(node, 'a void call has no value')
	return t ? e : notWasm(c, node)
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
		if (effect) return effect(c, node, out)
		const e = lowerCall(c, node)
		if (e.kind !== 'invalid') out.push({ kind: 'expr', expr: e })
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
 * @param {(decl: ts.VariableDeclaration, pattern: ts.ArrayBindingPattern) => void} [pattern]
 */
export function eachDeclarator(c, list, each, pattern) {
	if (!(list.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let))) unsupported(c, list, '`var`')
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
 * A module-level variable statement for a feature that declares variables by calling a static
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {OwnedVariables} owned
 */
export function ownVariables(c, node, owned) {
	if (!ts.isVariableStatement(node)) return false
	// a `declare` is for the feature that reports it
	if (ts.hasModifier(node, ts.SyntaxKind.DeclareKeyword)) return false
	const list = node.declarationList
	const exported = ts.hasModifier(node, ts.SyntaxKind.ExportKeyword)

	/** @param {ts.VariableDeclaration} decl */
	const lowererOf = (decl) => {
		const init = decl.initializer
		const key = init && ts.isCallExpression(init) ? callKey(c, init) : undefined
		return key && Object.hasOwn(owned, key) ? owned[key] : undefined
	}
	if (!list.declarations.some(lowererOf)) return false

	eachDeclarator(c, list, (decl, name) => {
		const handle = lowererOf(decl)
		if (handle) {
			handle(c, list, decl, name, exported)
		} else {
			c.report(decl, 'a `const` statement cannot be shared')
		}
	})
}

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {Stmt[]} out
 */
export function lowerVariables(c, list, out) {
	eachDeclarator(
		c,
		list,
		(decl, name) => {
			const type = c.project.typeOf(name)
			const local = c.hooks.declare(c, name, typeList(type)[0] ?? 'i32', false)
			const init = decl.initializer
			if (!init) return c.report(decl, 'a variable needs an initializer')
			const value = lowerValue(c, init)
			if (value.kind === 'invalid') return
			if (!type) return notWasm(c, decl, typeName(c, name))
			if (local) out.push(setVar('local', local.name, value, decl))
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
	if (!fn) return
	if (dispatch(c.statements.get(node.kind), c, node, out)) return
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
		} else {
			const value = lowerValue(c, node.expression)
			if (value.kind === 'invalid') return
			fn.returns.push(value.type[0])
			out.push({ kind: 'return', value })
		}
	} else if (ts.isIfStatement(node)) {
		const cond = lowerCondition(c, node.expression)
		const then_s = lowerBlock(c, node.thenStatement)
		const else_s = node.elseStatement ? lowerBlock(c, node.elseStatement) : []
		if (cond.kind !== 'invalid') out.push({ kind: 'if', cond, then_s, else_s })
	} else {
		unsupported(c, node)
	}
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
export function lowerCondition(c, node) {
	const hooked = c.hooks.condition(c, node)
	const exp = hooked ? at(hooked, node) : lowerValue(c, node)
	if (exp.kind === 'invalid') return exp
	const t = exp.type[0]
	return t === 'i32' ? exp : c.report(node, `condition must be i32, got ${t}`)
}

/**
 * Declare the parameters of a function as locals, reporting the ones that cannot be lowered.
 *
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression} node
 * @param {(param: ts.ParameterDeclaration, type?: ValType) => void} check
 */
export function lowerParams(c, node, check) {
	/** @type {Param[]} */
	const params = []
	for (const param of node.parameters) {
		const wasmType = typeList(c.project.typeOf(param.name))[0]
		if (param.dotDotDotToken || param.questionToken || param.initializer) {
			unsupported(c, param, 'rest, optional and default parameters')
		} else if (!ts.isIdentifier(param.name)) {
			unsupported(c, param, 'destructured parameters')
		} else {
			check(param, wasmType)
		}
		// declare it even when invalid, so uses of it do not report again
		if (ts.isIdentifier(param.name)) {
			const info = c.hooks.declare(c, param.name, wasmType ?? 'i32', true)
			if (info) params.push({ name: info.name, type: info.type })
		}
	}
	return params
}

/**
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration} node
 * @param {string} [namespace] The `declare namespace` this is declared in, if any
 */
export function lowerFunction(c, node, namespace) {
	const exported = ts.hasModifier(node, SyntaxKind.ExportKeyword)
	if (ts.hasModifier(node, SyntaxKind.AsyncKeyword)) unsupported(c, node, 'async functions')
	if (node.asteriskToken) unsupported(c, node, 'generators')
	if (node.typeParameters) unsupported(c, node, 'generic functions')
	if (ts.hasModifier(node, SyntaxKind.DefaultKeyword)) unsupported(c, node, 'default exports')
	if (!node.name) unsupported(c, node, 'anonymous functions')

	c.fn = newFn(node.name ? funcName(node) : '$anonymous')
	const fn = c.fn
	const tuple = c.hooks.tupleResults(c, node, true)
	fn.tuple = tuple

	const params = lowerParams(c, node, (param, wasmType) => {
		if (!param.type) {
			c.report(param, `parameter '${param.name.getText()}' needs a type annotation`)
		} else if (!wasmType) {
			notWasm(c, param, typeName(c, param.name))
		}
	})

	const declared = node.type && !tuple ? c.project.typeOf(node.type) : undefined
	checkResult(c, node, declared, tuple)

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
	const { inferred, mixed } = commonReturn(c, types)
	// a declared result is what each return is checked against, so only an inferred one can be mixed
	if (mixed && !declared && !tuple) {
		c.report(
			node.name ?? node,
			`all returns must have the same WASM type (found ${types.join(', ')})`,
		)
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
		body,
		node,
	})
}

/**
 * Report what is wrong with the result a function declares
 *
 * @param {LowerContext} c
 * @param {ts.FunctionDeclaration} node
 * @param {ValOrVoid} [declared] The WASM type of the annotation
 * @param {ValType[]} [tuple] What the feature for tuples made of the result, if it did
 */
function checkResult(c, node, declared, tuple) {
	if (tuple) return
	if (node.type && ts.isArrayTypeNode(node.type)) {
		c.report(node.type, 'plain arrays are not supported')
	} else if (node.type && !declared) {
		c.report(node.type, `return type '${typeName(c, node.type)}' is not a WASM type`)
	}
}

/**
 * The inferred return type for a function
 *
 * @param {LowerContext} c
 * @param {ValOrVoid[]} types The distinct types of its returns
 */
function commonReturn(c, types) {
	const [first] = types
	if (types.length < 2) return { inferred: first, mixed: false }
	const joined = c.hooks.commonType(c, types)
	return { inferred: joined ?? first, mixed: !joined }
}

/**
 * What a feature does with a call, if the call is of a static that one gives a meaning to
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} call
 */
export function callForm(c, call) {
	const key = callKey(c, call)
	return key ? c.calls.get(key) : undefined
}

/**
 * TS has checked that every path returns, but WASM still wants the stack to be valid at the end
 *
 * @param {Stmt[]} body
 * @param {ValType[]} results
 */
export function endBody(body, results) {
	if (results.length && body.at(-1)?.kind !== 'return') {
		body.push({ kind: 'expr', expr: op([], 'unreachable') })
	}
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerForm(c, node) {
	if (ts.isPropertyAccessExpression(node) && node.questionDotToken) {
		return unsupported(c, node, 'optional chaining')
	}

	const feature = c.expressions.get(node.kind)
	if (feature) return feature(c, node)

	if (ts.isCallExpression(node)) return lowerCall(c, node)
	if (ts.isParenthesizedExpression(node)) return lowerExpr(c, node.expression)
	if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) return lowerReference(c, node)

	return unsupported(c, node)
}

/**
 * A name used as a value (not as a callee)
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerReference(c, node) {
	if (ts.isPropertyAccessExpression(node)) {
		const field = c.hooks.field(c, node)
		if (field) return narrowed(c, node, field)
	}

	const sym = symbolOf(c, node)
	if (c.project.isIntrinsic(sym)) return c.report(node, 'intrinsics can only be called directly')

	if (sym?.declarations.some((d) => d.kind === SyntaxKind.FunctionDeclaration)) {
		const decl = functionDecl(sym)
		if (!decl) return INVALID
		if (otherFile(c, decl, node, 'functions')) return INVALID
		return c.hooks.functionValue(c, decl, node)
	}

	if (!sym) return c.report(node, `cannot resolve '${node.getText()}'`)
	if (ts.isPropertyAccessExpression(node)) return unsupported(c, node, 'property access')

	const special = c.hooks.reference(c, node, sym)
	if (special) return special

	const info = c.fn?.byId.get(sym.id)
	if (info) {
		const get = getLocal(info.type, info.name)
		const wrapped = narrowed(c, node, get)
		if (wrapped !== get) return wrapped
		// a use narrowed to `null` has no type of its own, but the variable still does
		const type = typeList(c.project.typeOf(node))
		return type.length ? { ...get, type } : get
	}

	return c.report(node, `cannot resolve '${node.getText()}' to a local or a module-level value`)
}

/**
 * A use that TypeScript knows to be of a narrower type than what the use reads.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {Expr} expr What the use reads, with its declared type
 * @returns {Expr}
 */
function narrowed(c, node, expr) {
	return expr.kind === 'invalid' ? expr : (c.hooks.narrow(c, node, expr) ?? expr)
}

/**
 * Assignments (e.g. `target = value`)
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
	const info = symbol && c.fn?.byId.get(symbol.id)
	if (info) {
		if (value.kind !== 'invalid') out.push(setVar('local', info.name, value, node))
		return
	}
	const target = lowerReference(c, left)
	if (value.kind === 'invalid') return
	const variable = variableOf(target)
	if (variable) {
		out.push(setVar(variable.scope, variable.name, value, node))
	} else if (target.kind !== 'invalid') {
		c.report(left, NOT_ASSIGNABLE)
	}
}

/**
 * A call that makes a literal of an intrinsic group, such as `i32.const(1)`.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {Literal} shape What it makes
 * @returns {Expr}
 */
function lowerConstCall(c, node, shape) {
	const name = node.expression.getText()

	/** @type {(number | bigint)[]} */
	const lanes = []

	let ok = true
	for (let i = 0; i < shape.count; i++) {
		const v = literalArg(c, node, node.arguments[i], name, shape)
		if (v === undefined) {
			ok = false
		} else {
			lanes.push(v)
		}
	}
	if (!ok) return INVALID
	if (shape.shape) return vector(shape.shape, lanes)
	return constant(shape.lane, lanes[0])
}

/**
 * A call of an instruction other than `const`.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {{ owner?: string; name: string }} intrinsic
 */
function lowerIntrinsicCall(c, node, intrinsic) {
	/** @type {Expr[]} */
	const args = []
	const { instructions } = c.project
	const group =
		intrinsic.owner && Object.hasOwn(instructions, intrinsic.owner)
			? instructions[intrinsic.owner]
			: undefined
	const instruction =
		group && Object.hasOwn(group, intrinsic.name) ? group[intrinsic.name] : undefined
	if (!instruction) {
		lowerAll(c, node.arguments)
		return c.report(node, `unknown intrinsic '${node.expression.getText()}'`)
	}

	/** @type {[keyof ArgKinds, ArgResult][]} */
	const parsed = []
	/** @type {number[]} */
	const imms = []
	let ok = true

	/** @type {Set<keyof ArgKinds>} */
	const kinds = new Set()
	for (const [kind, impl] of Object.entries(c.args)) {
		if (intrinsic.owner && impl.groups?.includes(intrinsic.owner)) {
			kinds.add(/** @type {keyof ArgKinds} */ (kind))
		}
	}
	const declared = instruction.params.map((param) => {
		if (typeof param !== 'object' || param.kind !== 'declared') return
		const arg = declaredArg(c, param)
		if (arg) {
			kinds.add(arg.kind)
		} else {
			unsupported(c, node, param.name)
			ok = false
		}
		return arg
	})

	for (const [i, arg] of node.arguments.entries()) {
		const param = instruction.params[i]
		if (typeof param === 'object' && param.kind === 'immediate') {
			const imm = immediateArg(c, arg, param.count)
			if (imm === undefined) {
				ok = false
			} else {
				imms.push(imm)
			}
		} else if (typeof param === 'object') {
			const read = declared[i]
			const result = read && parseArg(c, read.kind, arg, read.spec)
			if (read && result) {
				parsed.push([read.kind, result])
			} else {
				ok = false
			}
		} else {
			const a = lowerValue(c, arg)
			if (a.kind === 'invalid') {
				ok = false
			} else {
				args.push(a)
			}
		}
	}
	for (const kind of kinds) useArg(c, kind, node)
	if (!ok) return INVALID
	for (const [kind, result] of parsed) {
		const check = c.args[kind]?.check
		if (check && !check(c, node, /** @type {never} */ (result), args)) return INVALID
	}
	return /** @type {Expr} */ ({
		kind: 'op',
		type: typeList(instruction.result),
		op: `${intrinsic.owner}.${intrinsic.name}`,
		mem: parsed.flatMap(([, r]) => r.mem ?? []),
		names: parsed.flatMap(([, r]) => r.names ?? []),
		attrs: parsed.flatMap(([, r]) => r.attrs ?? []),
		imms,
		args,
	})
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} call
 * @param {ts.Node | undefined} arg
 * @param {string} name The call, such as `i32.const`, for messages
 * @param {Literal} shape What the literal must be
 */
function literalArg(c, call, arg, name, shape) {
	const literal = arg ? literalOf(arg) : undefined
	if (!arg || !literal) {
		c.report(arg ?? call, `${name} needs a numeric literal`)
		return
	}
	const error = literalError(literal, arg, name, shape)
	if (error) {
		c.report(arg, error)
		return
	}
	return shape.big ? BigInt(literal.value) : Number(literal.value)
}

/**
 * What is wrong with a literal
 *
 * @param {NonNullable<ReturnType<typeof literalOf>>} literal
 * @param {ts.Node} arg Where the literal is written
 * @param {string} name The call, such as `i32.const`, for messages
 * @param {Literal} shape What the literal must be
 */
function literalError(literal, arg, name, shape) {
	if (literal.kind === 'bigint') {
		if (!shape.big) return `${name} needs a number literal, not a bigint`
	} else if (shape.int) {
		if (!Number.isInteger(literal.value)) return `${literal.value} is not an integer`
	} else {
		const num = Number(literal.value)
		const stored = shape.lane === 'f32' ? Math.fround(num) : num
		if (!Number.isFinite(stored)) return `${arg.getText()} is invalid for ${shape.lane}`
	}

	if (shape.range) {
		const [min, max] = shape.range
		const n = BigInt(literal.value)
		if (n < min || n > max) {
			return `${literal.value} is out of range for ${shape.shape ?? shape.lane}`
		}
	}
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
		c.report(arg, 'this argument must be an integer literal')
		return
	}
	// TypeScript reports a value outside 0 to `count - 1`
	return value >= 0 && value < count ? value : undefined
}
/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function topLevel(c, node) {
	if (ts.isFunctionDeclaration(node)) {
		lowerFunction(c, node)
	} else if (dispatch(c.declarations.get(node.kind), c, node)) {
		// handled by a feature
	} else if (ts.isEmptyStatement(node) || ts.isTypeAliasDeclaration(node)) {
		// nothing to lower
	} else {
		unsupported(c, node)
	}
}
