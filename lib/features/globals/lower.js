import * as ts from '#/ts/adapter.js'
import { wasmName } from '#/names.js'
import { isRef, nonNull, FUNC_REF, EXTERN_REF } from '#/refs.js'

import {
	DEFAULT_IMPORT_MODULE,
	INVALID,
	callKey,
	importSource,
	isModuleLevel,
	intrinsicCall,
	misuse,
	op,
	otherFile,
	typeList,
	variableDecl,
} from '#/lower/context.js'
import { callForm, eachDeclarator, lowerCall, lowerExpr, ownVariables } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   ValidExpr,
 *   VariableLowerer
 * } from '#/types.d.ts'
 */

/**
 * The first part of an initializer that is not a constant expression, if there is one.
 *
 * @param {Expr} e
 * @returns {ValidExpr | undefined}
 */
function nonConstant(e) {
	// an invalid one is already reported
	if (e.kind === 'invalid') return
	if (e.kind === 'op' && e.constant) {
		for (const arg of e.args) {
			const bad = nonConstant(arg)
			if (bad) return bad
		}
		return
	}
	return e
}

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclaration} decl
 */
function lowerInitializer(c, decl) {
	const n = decl.initializer
	if (n?.kind === ts.SyntaxKind.NullKeyword) return lowerExpr(c, n)

	if (n && ts.isCallExpression(n)) {
		if (intrinsicCall(c, n)?.literal) return lowerCall(c, n)

		// a call form of a feature that can build a constant, which must be made of constants
		if (callForm(c, n)?.constant) {
			const init = lowerExpr(c, n)
			const bad = nonConstant(init)
			return bad ? c.report(bad.node ?? n, `${callKey(c, n)} must be made of constants`) : init
		}
	}

	return c.report(n ?? decl, 'module-level values must be initialized with a constant')
}

/**
 * A module-level `const` or `let` used as a value
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ts.Symbol} symbol
 */
function lowerGlobalRef(c, node, symbol) {
	const decl = variableDecl(symbol)
	if (decl && isModuleLevel(decl)) {
		if (otherFile(c, decl, node, 'values')) return INVALID
		// the global has its declared type
		const declared = typeList(c.project.typeOf(decl.name))
		const type = declared.length ? declared : typeList(c.project.typeOf(node))
		return op(type, 'global.get', [], [wasmName(decl.name.text)])
	}
}

/**
 * The one owner of a module-level variable statement.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerVariableStatement(c, node) {
	if (!ts.isVariableStatement(node)) return
	const list = node.declarationList
	const exported = ts.hasModifier(node, ts.SyntaxKind.ExportKeyword)

	if (ts.hasModifier(node, ts.SyntaxKind.DeclareKeyword)) {
		eachDeclarator(c, list, (decl) => c.report(decl, '`declare` is only for functions'))
		return
	}

	eachDeclarator(c, list, (decl, name) => {
		const init = lowerInitializer(c, decl)
		if (init.kind === 'invalid') return
		const type = init.type[0]
		;(c.module.globals ??= []).push({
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
 * The type an imported global has, which must be one value that a host can supply
 *
 * @param {LowerContext} c
 * @param {ts.TypeNode} arg
 */
function importedType(c, arg) {
	const { checker } = c.project
	const types = typeList(c.project.wasmTypeOf(checker.getTypeFromTypeNode(arg)))
	if (types.length !== 1) {
		c.report(arg, 'a global has one value type')
		return
	}
	const [type] = types
	if (isRef(type)) {
		const heap = nonNull(type)
		if (heap !== FUNC_REF && heap !== EXTERN_REF) {
			c.report(arg, 'only `externref` and `funcref` can be imported as a global')
			return
		}
	}
	return type
}

/**
 * `Global.import<T>(module?, field?)`, which is mutable when declared with `let`
 *
 * @type {VariableLowerer}
 */
function lowerGlobalImport(c, list, decl, name, exported) {
	const call = decl.initializer
	if (!call || !ts.isCallExpression(call)) return
	if (exported) c.report(decl, 'an imported global cannot be exported')
	const arg = call.typeArguments?.[0]
	if (!arg) c.report(call, 'a global import needs its type')
	// a bad import is still declared, so its uses do not report again
	const from = importSource(c, call, name.text) ?? {
		module: DEFAULT_IMPORT_MODULE,
		field: name.text,
	}
	;(c.module.globals ??= []).push({
		name: wasmName(name.text),
		type: (arg && importedType(c, arg)) || 'i32',
		mutable: !(list.flags & ts.NodeFlags.Const),
		from,
		node: decl,
	})
}

/** @type {Feature} */
export const globals = {
	name: 'globals',
	printer,
	calls: [
		['Global.import', { value: misuse('`Global.import` must initialize a module-level variable') }],
	],
	declarations: [
		[
			ts.SyntaxKind.VariableStatement,
			(c, node) => ownVariables(c, node, { 'Global.import': lowerGlobalImport }),
		],
		// the rest, so this comes after the one for what `Global.import` owns
		[ts.SyntaxKind.VariableStatement, lowerVariableStatement],
	],
	hooks: { reference: lowerGlobalRef },
}
