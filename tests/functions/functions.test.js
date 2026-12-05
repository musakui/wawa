import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('functions', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('prints folded WAT', (t) => {
		t.assert.fileSnapshot(wat('add.wa.ts'), `${import.meta.dirname}/add.wat`, {
			serializers: [(text) => text],
		})
	})

	test('add', async () => {
		const run = await instantiate('add.wa.ts')
		assert.equal(run('main'), 30)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
