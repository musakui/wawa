import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { compile } from '#/compile.js'
import { openProject } from '#/ts/adapter.js'
import { fromRoot, rejectedPrograms } from '../support.js'

describe('module', () => {
	describe('rejected', () => rejectedPrograms(import.meta.dirname))

	describe('output', () => {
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
})
