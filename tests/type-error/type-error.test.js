import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'

import { compile } from '#/compile.js'
import { openProject } from '#/ts/adapter.js'
import { formatDiagnostic } from '#/validate.js'

import { fromRoot } from '../support.js'

describe('type error fixture', () => {
	/** @type {ReturnType<typeof openProject>} */
	let project
	before(() => {
		project = openProject(fromRoot('tests/type-error/tsconfig.json'))
	})
	after(() => project.close())

	test('reports the TypeScript error with a location', () => {
		const diagnostics = project.getDiagnostics()
		assert.equal(diagnostics.length, 1)

		const message = formatDiagnostic(diagnostics[0], (f) => readFileSync(f, 'utf8'))
		assert.match(message, /type-error\.wa\.ts:2:\d+ - /)
		assert.match(message, /f32\.const\(1\)/)
	})

	test('compile reports it with ours, and emits nothing', () => {
		const { diagnostics, files } = compile(project)
		assert.deepEqual(diagnostics, project.getDiagnostics())
		assert.deepEqual(files, [])
	})
})
