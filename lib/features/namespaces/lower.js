import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'

import { lowerFunction } from '#/lower/core.js'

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
		} else {
			c.report(member, 'a declared namespace may only contain functions')
		}
	}
}

/** @type {Feature} */
export const namespaces = {
	name: 'namespaces',
	declarations: [[SyntaxKind.ModuleDeclaration, lowerModuleDeclaration]],
}
