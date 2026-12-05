import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

/** The memories `memories.wa.ts` imports, fresh for each instance */
const host = () => ({
	env: { shared: new WebAssembly.Memory({ initial: 1 }) },
	Host: { scratch: new WebAssembly.Memory({ initial: 1, maximum: 2 }) },
})

describe('memory', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('memory', async () => {
		const run = await instantiate('memory.wa.ts')
		const mem = run.exports.mem
		assert.ok(mem instanceof WebAssembly.Memory)
		assert.equal(mem.buffer.byteLength, 65536)

		assert.equal(run('roundtrip', 8, 123), 123)
		assert.equal(run('offsets', 77), 77)
		assert.equal(new DataView(mem.buffer).getInt32(8, true), 77)
		// little endian: byte 1 is 0x33, and the 16 bits at byte 2 are 0x1122
		assert.equal(run('bytes', 0x11223344), 0x33 + 0x1122)
		// the low 32 bits sign-extend, and the top byte is 0x0a
		assert.equal(run('wide', 0x0a00000000000005n), 15n)
		assert.equal(run('wide', 0xffffffffn), -1n)
		assert.equal(run('floats', 2.5, 1.5), 4)
		assert.equal(run('vector', 9), 9)
		assert.equal(run('fill_copy'), 0x07070707)

		// grow reports the old size, and fails at the limit
		assert.equal(run('resize'), 1 * 100 + (1 + 2))
		assert.equal(mem.buffer.byteLength, 2 * 65536)
		assert.equal(run('too_big'), -1)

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

	test('prints memory and access attributes', () => {
		const text = wat('memory.wa.ts')
		assert.match(text, /\(memory \$mem \(export "mem"\) 1 4\)/)
		assert.match(text, /\(i32\.store offset=8 align=4 /)
		assert.match(text, /\(i32\.load offset=4 /)
		assert.match(text, /\(v128\.store align=16 /)
		assert.match(text, /\(memory\.fill /)
		// the memory attributes come before the lane, which comes before the operands
		assert.match(text, /\(v128\.store8_lane offset=2 15\s+\(local\.get \$addr\)/)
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

		test('prints the imports first, and names a memory only when it is not the default', () => {
			const text = wat('memories.wa.ts')
			assert.ok(
				text.indexOf('(import "env" "shared" (memory $shared 1))') <
					text.indexOf('(memory $local (export "local") 1)'),
			)
			assert.match(text, /\(import "Host" "scratch" \(memory \$Host\.scratch 1 2\)\)/)
			assert.match(text, /\(i32\.store \$local /)
			assert.match(text, /\(i32\.store \$Host\.scratch offset=4 /)
			assert.match(text, /\(memory\.copy \$local 0 /)
			assert.match(text, /\(i32\.store \(local\.get \$a\) \(local\.get \$v\)\)/)
		})
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
