import * as ts from '#/ts/adapter.js'
import { wasmName } from '#/names.js'

import {
	INVALID,
	isModuleLevel,
	intrinsicCall,
	op,
	otherFile,
	typeList,
	unsupported,
	variableDecl,
} from '#/lower/context.js'
import { declarations, lowerCall, lowerExpr } from '#/lower/core.js'

import { printer } from './print.js'

/**
 * @import {
 *   Feature,
 *   LowerContext
 * } from '#/types.d.ts'
 */

/**
 * @param {LowerContext} c
 * @param {ts.VariableDeclaration} decl
 */
function lowerInitializer(c, decl) {
	const n = decl.initializer
	if (n?.kind === ts.SyntaxKind.NullKeyword) return lowerExpr(c, n)

	if (n && ts.isCallExpression(n) && intrinsicCall(c, n)?.literal) return lowerCall(c, n)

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
		declarations(c, list, (decl) => unsupported(c, decl, '`declare const`'))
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
