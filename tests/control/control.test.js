import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('control flow', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('control flow, globals and imports', async () => {
		/** @type {number[]} */
		const logged = []
		const run = await instantiate('control.wa.ts', {
			env: { log: (/** @type {number} */ n) => logged.push(n) },
			Host: { sin: Math.sin },
		})
		assert.equal(run('factorial', 5), 120)
		assert.equal(run('sum', 5), 10)
		assert.equal(run('sum', 1000), 4950)
		assert.equal(run('wave', 1), Math.sin(1))
		assert.equal(run('countdown', 5), 5)
		assert.equal(run('order', 2n, 3n), -1)
		assert.equal(run('order', 3n, 3n), 0)
		assert.equal(run('order', 4n, 3n), 1)
		assert.equal(run('nearer', 1, 2), 1)
		assert.equal(run('nearer', 3, 2), 0)
		assert.equal(run('max', 3, 9), 9)
		assert.equal(run('max', 9, 3), 9)
		assert.equal(run('smaller', 2.5, 1.5), 1.5)
		assert.equal(run('sign', -4), -1)
		assert.equal(run('sign', 0), 0)
		assert.equal(run('sign', 7), 1)
		assert.equal(run('absolute', -6), 6)
		assert.equal(run('absolute', 6), 6)
		assert.equal(run('isZero', 0), 1)
		assert.equal(run('isZero', 7), 0)
		assert.equal(run('isZero64', 0n), 1)
		assert.equal(run('isZero64', 7n), 0)
		assert.equal(run('notBelow', 3, 2), 1)
		assert.equal(run('notBelow', 1, 2), 0)
		assert.equal(run('notBelow', NaN, 2), 1)
		assert.deepEqual(logged, [1])
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
