import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { after, before, describe, test } from 'node:test'

import { isCallExpression, isPropertyAccessExpression, openProject } from './adapter.js'

/** @import {Node} from './adapter' */

/** @param {string} path Relative to the repo root */
const fromRoot = (path) => fileURLToPath(import.meta.resolve(`../../${path}`))

describe('examples project', () => {
	/** @type {ReturnType<typeof openProject>} */
	let project
	before(() => {
		project = openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	test('has no diagnostics outside the files that are rejected on purpose', () => {
		const diagnostics = project.getDiagnostics().filter((d) => !d.fileName?.includes('.errors.'))
		assert.deepEqual(diagnostics, [])
	})

	test('recognizes intrinsic callees by declaration', () => {
		const file = project.sourceFiles.find((f) => f.endsWith('/add.wa.ts'))
		assert.ok(file)
		const sourceFile = project.program.getSourceFile(file)
		assert.ok(sourceFile)

		/** @type {Record<string, boolean>} */
		const calls = {}
		/** @param {Node} node */
		const visit = (node) => {
			if (isCallExpression(node)) {
				const { expression } = node
				const target = isPropertyAccessExpression(expression) ? expression.name : expression
				calls[expression.getText()] = project.isIntrinsic(
					project.checker.getSymbolAtLocation(target),
				)
			}
			node.forEachChild(visit)
		}
		visit(sourceFile)

		assert.deepEqual(calls, {
			'i32.add': true,
			'i32.const': true,
			add: false,
		})
	})
})
