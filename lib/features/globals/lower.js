import * as ts from '#/ts/adapter.js'
import { wasmName } from '#/names.js'

import {
	INVALID,
	callKey,
	isModuleLevel,
	intrinsicCall,
	op,
	otherFile,
	typeList,
	variableDecl,
} from '#/lower/context.js'
import { callForm, declarations, lowerCall, lowerExpr } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   ValidExpr
 * } from '#/types.d.ts'
 */

/**
 * The call a declaration is initialized with, if it makes a global
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclaration} decl
 */
const globalOf = (c, decl) =>
	decl.initializer && ts.isCallExpression(decl.initializer)
		? callForm(c, decl.initializer)?.global
		: undefined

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
 * The one owner of a module-level variable statement. It is a `declare const` or a plain global.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerVariableStatement(c, node) {
	if (!ts.isVariableStatement(node)) return
	const list = node.declarationList
	const exported = ts.hasModifier(node, ts.SyntaxKind.ExportKeyword)

	if (ts.hasModifier(node, ts.SyntaxKind.DeclareKeyword)) {
		declarations(c, list, (decl, name) => {
			c.hooks.declaredConst(c, list, decl, name, exported)
		})
		return
	}

	if (list.declarations.some((d) => globalOf(c, d))) {
		declarations(c, list, (decl, name) => {
			const global = globalOf(c, decl)
			if (global) {
				global(c, list, decl, name, exported)
			} else {
				c.report(decl, 'a memory or tag cannot share a `const` statement with other values')
			}
		})
		return
	}

	declarations(c, list, (decl, name) => {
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

/** @type {Feature} */
export const globals = {
	name: 'globals',
	printer,
	hooks: { reference: lowerGlobalRef },
	declarations: [[ts.SyntaxKind.VariableStatement, lowerVariableStatement]],
}
