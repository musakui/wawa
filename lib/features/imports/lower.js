import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { wasmName } from '#/names.js'
import { isRef } from '#/refs.js'

import { functionDecl, symbolOf, typeList, unsupported } from '#/lower/context.js'

/**
 * @import {
 *   Feature,
 *   LowerContext,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * Report a type that an imported function cannot have
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ValType} type
 */
function reportImported(c, node, type) {
	if (isRef(type)) c.report(node, 'a ref cannot be passed between files')
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function rejectBetweenFiles(c, node) {
	unsupported(c, node, 'imports and re-exports between files')
}

/**
 * Lower `import { a, b } from './other.wa.ts'` into WASM function imports.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerImport(c, node) {
	if (!ts.isImportDeclaration(node)) return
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
		c.report(node, 'only named value imports from `.wa.ts` files are supported')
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
			reportImported(c, spec, t)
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
			results = typeList(ret)
		}
		for (const r of results) reportImported(c, spec, r)
		;(c.importedFuncs ??= new Map()).set(decl, name)
		;(c.module.imports ??= []).push({
			module: mod,
			field,
			name,
			params,
			results,
			node: spec,
		})
	}
}

/** @type {Feature} */
export const imports = {
	name: 'imports',
	declarations: [
		[SyntaxKind.ImportDeclaration, lowerImport],
		[SyntaxKind.ExportDeclaration, rejectBetweenFiles],
		[SyntaxKind.ExportAssignment, rejectBetweenFiles],
		[SyntaxKind.ImportEqualsDeclaration, rejectBetweenFiles],
	],
}
