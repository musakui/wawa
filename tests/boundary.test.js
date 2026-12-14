import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs } from './support.js'

// How bytes cross the boundary: text is encoded into an imported memory, and the module's answer
// is read back out of it with an offset and a length (see "Getting bytes across" in
// docs/todo/arrays.md).
describe('bytes across the JS boundary', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('text goes in with TextEncoder and comes out with TextDecoder', async () => {
		const memory = new WebAssembly.Memory({ initial: 1 })
		const run = await instantiate('boundary.wa.ts', { env: { mem: memory } })

		const input = 'héllo, wörld'
		const { written } = new TextEncoder().encodeInto(input, new Uint8Array(memory.buffer, 16))
		const result = run('upcase', 16, written)

		assert.equal(result, 16 + written)
		const bytes = new Uint8Array(memory.buffer, result, written)
		// only the ASCII letters change, so the bytes of `é` and `ö` are the same
		assert.equal(new TextDecoder().decode(bytes), 'HéLLO, WöRLD')
		// the input is left as it was
		assert.equal(new TextDecoder().decode(new Uint8Array(memory.buffer, 16, written)), input)
	})

	test('an empty input is an empty output', async () => {
		const memory = new WebAssembly.Memory({ initial: 1 })
		const run = await instantiate('boundary.wa.ts', { env: { mem: memory } })
		assert.equal(run('upcase', 100, 0), 100)
	})

	test('growing the memory leaves a view of the old buffer behind', async () => {
		const memory = new WebAssembly.Memory({ initial: 1 })
		const run = await instantiate('boundary.wa.ts', { env: { mem: memory } })

		const before = memory.buffer
		const at = run('grow')

		// the old buffer is detached, so a host reads `memory.buffer` again after a call that may grow
		assert.equal(before.byteLength, 0)
		assert.equal(new Uint8Array(memory.buffer)[at], 42)
	})
})
