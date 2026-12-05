import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { after, before, describe, test } from 'node:test'

import { openProject } from '../ts/adapter.js'
import { closures } from './closures.js'
import { exceptions } from './exceptions.js'
import { functionValues } from './function-values.js'
import { features, lower } from './index.js'
import { loops } from './loops.js'
import { memory } from './memory.js'
import { comparisons } from './comparisons.js'
import { conditional } from './conditional.js'
import { structs } from './structs.js'
import { tuples } from './tuples.js'

/** @param {string} path Relative to the repo root */
const fromRoot = (path) => fileURLToPath(import.meta.resolve(`../../${path}`))

/**
 * Every feature but these
 *
 * @param {...import('../types').Feature} off
 */
const without = (...off) => features.filter((f) => !off.includes(f))

describe('features', () => {
	/** @type {ReturnType<typeof openProject>} */
	let project
	before(() => {
		project = openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	/** @param {string} name A valid program in the tests folder */
	const only = (name) => ({
		...project,
		sourceFiles: project.sourceFiles.filter((f) => f.endsWith(`/${name}`)),
	})

	test('without closures, a closure is unsupported but function values still work', () => {
		const { diagnostics } = lower(only('closures.wa.ts'), without(closures))
		assert.ok(diagnostics.length)
		assert.ok(diagnostics.every((d) => d.text === 'unsupported syntax: closures'))
		assert.deepEqual(lower(only('function-values.wa.ts'), without(closures)).diagnostics, [])
	})

	test('without function values, a function is not a value', () => {
		const { diagnostics } = lower(only('function-values.wa.ts'), without(functionValues, closures))
		assert.ok(diagnostics.some((d) => d.text.includes('function values')))
	})

	test('a feature needs what it is built on', () => {
		assert.throws(() => lower(only('closures.wa.ts'), [closures]), /needs 'functionValues'/)
	})

	/**
	 * @param {import('../types').Feature} off
	 * @param {string} name The program that uses it
	 * @param {string} says What at least one diagnostic says
	 */
	const needed = (off, name, says) =>
		test(`without ${off.name}, ${name} is rejected`, () => {
			const { diagnostics } = lower(only(name), without(off))
			assert.ok(
				diagnostics.some((d) => d.text.includes(says)),
				`expected a diagnostic with '${says}'`,
			)
		})

	needed(loops, 'control.wa.ts', 'unsupported syntax: `while` loops')
	needed(loops, 'control.wa.ts', 'unsupported syntax: `for` loops')
	needed(comparisons, 'control.wa.ts', "unsupported operator '>'")
	needed(conditional, 'control.wa.ts', 'unsupported syntax: the conditional operator')
	needed(tuples, 'tuples.wa.ts', 'unsupported syntax: destructuring')
	needed(structs, 'structs.wa.ts', 'unsupported syntax: `new`')
	needed(structs, 'structs.wa.ts', 'unsupported syntax: classes')
	needed(exceptions, 'exceptions.wa.ts', 'unsupported syntax: `try`')
	needed(memory, 'memory.wa.ts', 'unsupported syntax: memory')
	needed(memory, 'memories.wa.ts', 'unsupported syntax: `declare const`')

	test('what a feature leaves out does not stop the others', () => {
		assert.deepEqual(lower(only('closures.wa.ts'), without(exceptions, memory)).diagnostics, [])
		assert.deepEqual(lower(only('memory.wa.ts'), without(exceptions, tuples)).diagnostics, [])
	})
})
