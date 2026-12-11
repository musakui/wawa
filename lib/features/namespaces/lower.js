import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'

import { declarations, lowerFunction } from '#/lower/core.js'

/**
 * @import {
 *   Feature,
 *   LowerContext
 * } from '#/types.d.ts'
 */

/**
 * Whether a node is `declare namespace Name { ... }`
 *
 * @param {ts.Node} node
 * @returns {node is ts.ModuleDeclaration & { name: ts.Identifier; body: ts.ModuleBlock }}
 */
const isDeclareNamespace = (node) =>
	ts.isModuleDeclaration(node) &&
	ts.hasModifier(node, SyntaxKind.DeclareKeyword) &&
	ts.isIdentifier(node.name) &&
	!!node.body &&
	ts.isModuleBlock(node.body)

/**
 * Lower each declared constant of a list, as an import that is not exported
 *
 * @param {LowerContext} c
 * @param {ts.VariableDeclarationList} list
 * @param {string} [namespace]
 */
function declaredConsts(c, list, namespace) {
	declarations(c, list, (decl, name) => {
		c.hooks.declaredConst(c, list, decl, name, false, namespace)
	})
}

/**
 * Lower `declare namespace Name { ... }` into namespaced imports.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerModuleDeclaration(c, node) {
	if (!ts.isModuleDeclaration(node)) return
	if (!isDeclareNamespace(node)) {
		c.report(node, 'only `declare namespace Name { function ... }` is supported')
		return
	}
	for (const member of node.body.statements) {
		if (ts.isFunctionDeclaration(member)) {
			lowerFunction(c, member, node.name.text)
		} else if (ts.isVariableStatement(member)) {
			declaredConsts(c, member.declarationList, node.name.text)
		} else {
			c.report(member, 'a declared namespace may only contain functions and memories')
		}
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
			declaredConsts(c, node.declarationList)
		} else if (isDeclareNamespace(node)) {
			for (const member of node.body.statements) {
				if (!ts.isVariableStatement(member)) continue
				declaredConsts(c, member.declarationList, node.name.text)
			}
		}
	}
}

/** @type {Feature} */
export const namespaces = {
	name: 'namespaces',
	declarations: [[SyntaxKind.ModuleDeclaration, lowerModuleDeclaration]],
	hooks: { ambient: lowerAmbient },
}
