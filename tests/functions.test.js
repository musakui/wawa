import { describe, test } from 'node:test'

import { programs } from './support.js'

// the checks on values are in the fixtures. A snapshot cannot be written in one.
describe('functions', () => {
	const { wat } = programs(import.meta.dirname)

	test('prints folded WAT', (t) => {
		t.assert.fileSnapshot(wat('add.wa.ts'), `${import.meta.dirname}/add.wat`, {
			serializers: [(text) => text],
		})
	})
})
