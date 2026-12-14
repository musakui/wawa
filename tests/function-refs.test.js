import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs } from './support.js'

// A function value is a typed reference, which JS holds as the function itself. JS cannot make a
// WASM function, so what the host gives back has to come from an instance that exports one.
describe('function values across the boundary', () => {
	const { instantiate } = programs(import.meta.dirname)

	/** The functions of one instance, handed to another as its host */
	const host = async () => {
		const lib = await instantiate('function-exports.wa.ts')
		return {
			env: {
				pick: lib.exports.pick,
				call: lib.exports.call,
				fetchDouble: lib.exports.pickAny,
				fetchOther: lib.exports.pickOther,
			},
		}
	}

	const run = async () => instantiate('function-refs.wa.ts', await host())

	test('a function goes out through an export and comes back through an import', async () => {
		const f = await run()
		assert.equal(f('across', 4), 8)
		assert.equal(f('given', 5), 10)
	})

	test('a funcref cast to its type is called as that type', async () => {
		const f = await run()
		assert.equal(f('cast', 5), 10)
	})

	test('a funcref of another type is not that type', async () => {
		const f = await run()
		assert.equal(f('testRight'), 1)
		assert.equal(f('testWrong'), 0)
		assert.throws(() => f('castWrong'), WebAssembly.RuntimeError)
	})

	test('a function of this module as a funcref, and null', async () => {
		const f = await run()
		assert.equal(f('here'), 1)
		assert.equal(f('none'), 0)
	})

	test('a function value that JS made is refused', async () => {
		const lib = await instantiate('function-exports.wa.ts')
		assert.throws(() => lib('call', (/** @type {number} */ x) => x, 1), TypeError)
		assert.throws(() => lib('call', null, 1), TypeError)
		// the function that it gave out is one that it takes
		assert.equal(lib('call', lib('pick'), 6), 12)
	})
})
