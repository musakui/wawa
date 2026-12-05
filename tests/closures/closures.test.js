import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('closures', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('captured values, shared boxes and nested closures', async () => {
		const run = await instantiate('closures.wa.ts')
		assert.equal(run('adder', 3, 4), 7)
		assert.equal(run('scaled', 5, 6), 30)
		// the counters do not share state: a counted to 3, b to 1
		assert.equal(run('independent'), 301)
		// two closures made together see each other's changes
		assert.equal(run('shared', 4), 4)
		assert.equal(run('shared', 0), 0)
		// and the function that made them sees them too
		assert.equal(run('afterwards'), 8)
		assert.equal(run('parameter', 5), 15)
		assert.equal(run('nestedSum', 1, 20, 300), 321)
		assert.equal(run('expression', 9), 10)
	})

	test('a closure is lifted to code that takes an environment of what it captured', () => {
		const text = wat('closures.wa.ts')
		assert.match(text, /\(type \$env\.makeAdder\.0 \(struct \(field \$c0 i32\)\)\)/)
		assert.match(text, /\(type \$box\.i32 \(struct \(field \$v \(mut i32\)\)\)\)/)
		assert.match(text, /\(ref\.cast \(ref \$env\.makeAdder\.0\) \(local\.get \$env\)\)/)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
