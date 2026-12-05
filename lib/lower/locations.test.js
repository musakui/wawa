import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { after, before, describe, test } from 'node:test'

import { openProject } from '../ts/adapter.js'
import { features, lower } from './index.js'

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
		const found = located(func('control.wa.ts', 'countdown'))
		assert.ok(found.includes('op: i32.sub(n, i32.const(1))'))
		assert.ok(found.includes('const: i32.const(0)'))
		assert.ok(found.includes('local: n'))
	})

	test('a comparison used as a condition knows its source', () => {
		const found = located(func('control.wa.ts', 'countdown'))
		assert.ok(found.includes('op: n > i32.const(0)'))
	})

	test('an expression a feature makes up has none', () => {
		const fn = func('control.wa.ts', 'countdown')
		const negated = [...expressions(fn.body)].filter((e) => e.kind === 'op' && e.op === 'i32.eqz')
		assert.equal(negated.length, 1)
		assert.equal(negated[0]?.kind === 'op' && negated[0].node, undefined)
	})
})
