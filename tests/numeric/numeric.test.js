import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('numeric types', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('64-bit and float', async () => {
		const run = await instantiate('wide.wa.ts')
		assert.equal(run('big'), 9n)
		assert.ok(Math.abs(Number(run('mix', 3, 4)) - 4.8) < 1e-6)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
