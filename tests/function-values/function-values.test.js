import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('function values', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('functions are passed, returned, stored and called', async () => {
		const run = await instantiate('function-values.wa.ts', {
			env: { host: (/** @type {number} */ x) => x + 100 },
		})
		assert.equal(run('demo'), 42)
		assert.equal(run('imported', 5), 105)
		assert.equal(run('nested', 5), 20)
		assert.equal(run('choose', 1, 10), 20)
		assert.equal(run('choose', 0, 10), 11)
		// the result of a call is called without being named
		assert.equal(run('chained', 1, 7), 14)
		assert.equal(run('chained', 0, 7), 8)
		assert.equal(run('viaField', 0, 3, 4), 7)
		assert.equal(run('viaField', 1, 3, 4), 12)
		assert.equal(run('bumped', 6), 6)
	})

	test('a function is wrapped once, in code that takes the environment it ignores', () => {
		const text = wat('function-values.wa.ts')
		assert.equal(text.match(/\(func \$double\$clo /g)?.length, 1)
		assert.match(text, /\(func \$double\$clo \(type \$fn\.i32\.to\.i32\) \(param \$env /)
		assert.match(text, /\(elem declare func \$double\$clo \$inc\$clo/)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
