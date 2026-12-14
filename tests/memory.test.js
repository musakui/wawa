import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs } from './support.js'

/** The memories `memories.wa.ts` imports, fresh for each instance */
const host = () => ({
	env: { shared: new WebAssembly.Memory({ initial: 1 }) },
	Host: {
		scratch: new WebAssembly.Memory({ initial: 1, maximum: 2 }),
		// imported though nothing uses it
		other_name: new WebAssembly.Memory({ initial: 1 }),
	},
})

// the checks on values are in the fixtures. These look at the memories themselves.
describe('memory', () => {
	const { instantiate } = programs(import.meta.dirname)

	test('the memory is exported, and what was stored is in it', async () => {
		const run = await instantiate('memory.wa.ts')
		const mem = run.exports.mem
		assert.ok(mem instanceof WebAssembly.Memory)
		assert.equal(mem.buffer.byteLength, 65536)

		assert.equal(run('offsets', 77), 77)
		assert.equal(new DataView(mem.buffer).getInt32(8, true), 77)

		// grow reports the old size, and the memory is bigger after it
		run('resize')
		assert.equal(mem.buffer.byteLength, 2 * 65536)

		// the limits of this one came from a type alias
		const aliased = run.exports.aliased
		assert.ok(aliased instanceof WebAssembly.Memory)
		assert.equal(aliased.buffer.byteLength, 2 * 65536)
	})

	test('lane loads and stores', async () => {
		const run = await instantiate('memory.wa.ts')
		const mem = run.exports.mem
		assert.ok(mem instanceof WebAssembly.Memory)
		const view = new DataView(mem.buffer)

		view.setInt32(100, 0x01020304, true)
		assert.equal(run('splat', 100), 0x01020304)

		// bytes 0xff and 0x80 are -1 and -128 signed, and 255 and 128 unsigned
		view.setUint8(200, 0)
		view.setUint8(201, 0x80)
		assert.equal(run('widen', 200), -128 + 128 * 1000)

		// load32_zero keeps the first 32 bits and zeroes the other lanes
		view.setInt32(300, 5, true)
		view.setInt32(304, 99, true)
		assert.equal(run('zeroed', 300), 5)

		view.setUint16(400, 0xbeef, true)
		assert.equal(run('load_lane', 400), 0xbeef + 0x1111)

		assert.equal(run('store_lane', 500, 0x7f), 0x7f)
		assert.equal(view.getUint8(502), 0x7f)
	})

	describe('several and imported memories', () => {
		test('an access uses the default memory unless it names another', async () => {
			const imports = host()
			const run = await instantiate('memories.wa.ts', imports)
			const local = run.exports.local
			assert.ok(local instanceof WebAssembly.Memory)

			run('poke', 8, 5)
			assert.equal(new DataView(imports.env.shared.buffer).getInt32(8, true), 5)
			assert.equal(run('peek', 8), 5)
			assert.equal(run('peek_local', 8), 0)

			run('poke_local', 16, 9)
			assert.equal(new DataView(local.buffer).getInt32(16, true), 9)
			assert.equal(run('peek', 16), 0)

			// the offset is added to the address, in the named memory
			run('poke_scratch', 0, 7)
			assert.equal(new DataView(imports.Host.scratch.buffer).getInt32(4, true), 7)
			assert.equal(run('peek_scratch', 0), 7)
		})

		test('memory.copy goes between memories, and sizes are per memory', async () => {
			const imports = host()
			const run = await instantiate('memories.wa.ts', imports)
			run('poke', 8, 5)
			run('copy_in', 32)
			assert.equal(run('peek_local', 8), 5)

			assert.equal(run('pages'), 1 + 1 * 10 + 1 * 100)
			assert.equal(run('grow_scratch'), 1)
			assert.equal(run('pages'), 1 + 1 * 10 + 2 * 100)
			assert.equal(run('grow_scratch'), -1)
		})

		test('the limits of an import are what the host must satisfy', async () => {
			const imports = host()
			imports.Host.scratch = new WebAssembly.Memory({ initial: 1, maximum: 3 })
			await assert.rejects(instantiate('memories.wa.ts', imports), WebAssembly.LinkError)
		})
	})
})
