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
		// nested try, and a match run for its effect: each throw adds 3 until the loop is done
		assert.equal(run('nested', 5), 10)
		assert.equal(run('nested', -1), 12)
		assert.equal(run('nested', 200), 12)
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

	test('an imported tag is the host tag, so JS catches what the module throws', async () => {
		const fail = new WebAssembly.Tag({ parameters: ['i32'] })
		const finished = new WebAssembly.Tag({ parameters: [] })
		const run = await instantiate('exceptions-import.wa.ts', {
			env: { fail },
			Host: { finished },
		})
		assert.equal(run('caught', 3), 6)
		assert.throws(
			() => run('finish'),
			(error) => {
				assert.ok(error instanceof WebAssembly.Exception)
				assert.ok(error.is(finished))
				assert.ok(!error.is(fail))
				return true
			},
		)
		// a tag the module makes is its own, though it has the same payload
		assert.equal(run('distinct'), 7)
	})

	describe('rethrow', () => {
		test('`Tag.rethrow(e)` in a case throws what was caught, with its payload', async () => {
			const run = await instantiate('exceptions.wa.ts')
			const tag = run.exports.OutOfRange
			assert.equal(run('rethrowCase', 5), 0)
			// a case that is not the rethrow handles it
			assert.equal(run('rethrowCase', 50), 9)
			try {
				run('rethrowCase', -1)
				assert.fail('expected an exception')
			} catch (error) {
				assert.ok(error instanceof WebAssembly.Exception)
				assert.ok(error.is(tag))
				assert.equal(error.getArg(tag, 0), 1)
			}
			// what no case names goes on as well
			assert.throws(() => run('rethrowCase', 200), WebAssembly.Exception)
		})

		test('a rethrow in a match run for its effect reaches the outer handler', async () => {
			const run = await instantiate('exceptions.wa.ts')
			assert.equal(run('rethrowEffect', 5), 0)
			assert.equal(run('rethrowEffect', 50), 7)
			// the outer one sees the payload of what the inner one threw again
			assert.equal(run('rethrowEffect', -1), 101)
			assert.throws(() => run('rethrowEffect', 200), WebAssembly.Exception)
		})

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
