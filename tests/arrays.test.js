import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'

import * as ts from '#/ts/adapter.js'

import { fromRoot } from './support.js'

const file = fromRoot('tests/arrays.errors.wa.ts')

// Whether an element can be assigned, and what an element is, are in the types of `array.d.ts` and
// nowhere else: the lowering trusts TypeScript, so this is what stops `array.set` on a `ConstArr`.
describe('arrays: what TypeScript rejects', () => {
	/** @type {ReturnType<typeof ts.openProject>} */
	let project
	before(() => {
		project = ts.openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	/** @param {string} text */
	const reported = (text) =>
		project
			.getDiagnostics()
			.some((d) => d.fileName && ts.samePath(d.fileName, file) && d.text.includes(text))

	test('an element of a ConstArr cannot be assigned', () => {
		assert.ok(reported("'Fixed' is not assignable to parameter of type 'Arr<i32>'"))
	})

	test('a value is of the element type', () => {
		assert.ok(reported("'f64' is not assignable to parameter of type 'i32'"))
	})

	test('two arrays of different elements are not copied between', () => {
		assert.ok(reported("'Floats' is not assignable to parameter of type 'ConstArr<i32>'"))
	})

	// the other side of packing: to TypeScript `Arr<u8>` is `Arr<i32>`, and the compiler tells them apart
	test('a packed array is not told apart from a wide one', () => {
		const copy = "'Bytes' is not assignable"
		assert.ok(!reported(copy), 'TypeScript now tells them apart, so the check of ours is redundant')
	})
})
