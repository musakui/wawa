import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('tuples', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('tuples', async () => {
		const run = await instantiate('tuples.wa.ts')
		assert.deepEqual(run('swap', 1, 2), [2, 1])
		assert.equal(run('use', 47), 4 + 7)
		assert.equal(run('remainder', 50), 1)
		assert.equal(run('quotient', 50), 7)
		assert.equal(run('widest', 3), 9)
		assert.equal(run('ignored', 5), 5)
	})

	test('prints multi-value returns and destructuring', () => {
		const text = wat('tuples.wa.ts')
		assert.match(text, /\(result i32 i32\)/)
		assert.match(text, /\(return\n\t+\(i32\.div_s .*\)\n\t+\(i32\.rem_s .*\)\n\t+\)/)
		assert.match(text, /\(call \$divmod .*\)\n\t\t\(local\.set \$r\)\n\t\t\(local\.set \$q\)/)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
