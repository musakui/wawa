import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs } from './support.js'

// the checks on values are in the fixtures. This one needs to see what the host is called with.
describe('imports', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('a call to an import reaches the host', async () => {
		/** @type {number[]} */
		const logged = []
		const run = await instantiate('imports.wa.ts', {
			env: { log: (/** @type {number} */ n) => logged.push(n) },
			Host: { sin: Math.sin },
		})
		run('wave', 1)
		assert.deepEqual(logged, [1])
	})
})
