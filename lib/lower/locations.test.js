import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { openProject } from '#/ts/adapter.js'
import { features } from '#/features/index.js'
import { lower } from './index.js'

/**
 * @import {
 *   Expr,
 *   Func
 * } from '../types'
 */

/** @param {string} path Relative to the repo root */
const fromRoot = (path) => fileURLToPath(import.meta.resolve(`../../${path}`))

/**
 * Every expression in the IR under `x`, outermost first. A `node` is a TypeScript handle, not IR.
 *
 * @param {unknown} x
 * @yields {Expr}
 * @returns {Generator<Expr>}
 */
function* expressions(x) {
	if (!x || typeof x !== 'object') return
	if ('type' in x && Array.isArray(x.type)) yield /** @type {Expr} */ (x)
	for (const [key, value] of Object.entries(x)) {
		if (key !== 'node') yield* expressions(value)
	}
}

/**
 * The source of every expression that has one, as `kind: text`
 *
 * @param {Func} fn
 */
const located = (fn) =>
	[...expressions(fn.body)].flatMap((e) =>
		e.kind !== 'invalid' && e.node ? [`${e.kind}: ${e.node.getText()}`] : [],
	)

describe('source locations in the IR', () => {
	/** @type {ReturnType<typeof openProject>} */
	let project
	before(() => {
		project = openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	/**
	 * @param {string} file
	 * @param {string} name
	 * @returns {Func}
	 */
	const func = (file, name) => {
		const { modules, diagnostics } = lower(
			{ ...project, sourceFiles: project.sourceFiles.filter((f) => f.endsWith(`/${file}`)) },
			features,
		)
		assert.deepEqual(diagnostics, [])
		const found = modules[0]?.module.funcs.find((f) => f.name === `$${name}`)
		assert.ok(found, `no function ${name}`)
		return found
	}

	test('an expression knows the source it came from', () => {
		assert.deepEqual(located(func('add.wa.ts', 'add')), ['op: i32.add(a, b)', 'op: a', 'op: b'])
		assert.deepEqual(located(func('add.wa.ts', 'main')), [
			'op: x = i32.const(10)',
			'op: i32.const(10)',
			'op: y = i32.const(20)',
			'op: i32.const(20)',
			'op: add(x, y)',
			'op: x',
			'op: y',
		])
	})

	test('every expression the core lowers has a source', () => {
		for (const name of ['add', 'main']) {
			const all = [...expressions(func('add.wa.ts', name).body)].filter((e) => e.kind !== 'invalid')
			assert.ok(all.length)
			assert.deepEqual(
				all.filter((e) => !e.node),
				[],
			)
		}
	})
})
