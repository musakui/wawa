import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'

import { compile } from '#/compile.js'
import { openProject } from '#/ts/adapter.js'

import { fromRoot } from './support.js'

// the rejected programs are checked by `fixtures.test.js`
describe('module', () => {
	/** @type {ReturnType<typeof openProject>} */
	let rejected
	before(() => {
		rejected = openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => rejected.close())

	test('prints nothing when anything was reported', () => {
		const { diagnostics, files } = compile(rejected)
		assert.ok(diagnostics.length > 0)
		assert.deepEqual(files, [])
	})
})
