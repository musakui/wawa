import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs, rejectedPrograms } from './support.js'

describe('exceptions', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('exceptions', async () => {
		const run = await instantiate('exceptions.wa.ts')
		// typed catches, with an `else` for everything else
		assert.equal(run('safe', 5), 5)
		assert.equal(run('safe', -1), 1)
		assert.equal(run('safe', 50), 9)
		assert.equal(run('safe', 200), -1)
		// catch-all
		assert.equal(run('swallow', 5), 1)
		assert.equal(run('swallow', -1), 2)
		// nested try, and `break` out of a handler
		assert.equal(run('nested', 5), 10)
		assert.equal(run('nested', -1), 3)
		assert.equal(run('nested', 200), 3)
	})

	test('an uncaught exception reaches JS as a WebAssembly.Exception of the exported tag', async () => {
		const run = await instantiate('exceptions.wa.ts')
		const tag = run.exports.OutOfRange
		assert.ok(tag instanceof WebAssembly.Tag)
		assert.equal(run('propagates', 7), 7)
		try {
			run('propagates', -1)
			assert.fail('expected an exception')
		} catch (error) {
			assert.ok(error instanceof WebAssembly.Exception)
			assert.ok(error.is(tag))
			assert.equal(error.getArg(tag, 0), 1)
		}
	})

	test('a catch chain without `else` lets other exceptions propagate', async () => {
		const run = await instantiate('exceptions.wa.ts')
		assert.equal(run('partial', 5), 5)
		assert.equal(run('partial', -1), 11)
		// `Overflow` has no guard, so it reaches the caller
		assert.throws(() => run('partial', 200), WebAssembly.Exception)
	})

	describe('rethrow', () => {
		test('the payload survives `throw e`', async () => {
			const run = await instantiate('exceptions.wa.ts')
			const tag = run.exports.OutOfRange
			assert.equal(run('rethrow', 5), 0)
			try {
				run('rethrow', -1)
				assert.fail('expected an exception')
			} catch (error) {
				assert.ok(error instanceof WebAssembly.Exception)
				assert.ok(error.is(tag))
				assert.equal(error.getArg(tag, 0), 1)
			}
		})

		test('what a chain does not handle goes on, and an outer handler gets it', async () => {
			const run = await instantiate('exceptions.wa.ts')
			assert.equal(run('select', 5), 0)
			assert.equal(run('select', -1), 2)
			assert.throws(() => run('select', 200), WebAssembly.Exception)
			assert.equal(run('passedOn', 5), 0)
			assert.equal(run('passedOn', -1), 1)
			assert.equal(run('passedOn', 200), -1)
		})
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
