import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { programs, rejectedPrograms } from './support.js'

describe('data', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('prints a segment with every byte escaped, and the memory it names', () => {
		const text = wat('data.wa.ts')
		assert.match(text, /\(data\s+\(i32\.const 16\)\s+"\\68\\69\\21"\)/)
		assert.match(text, /\(data\s+\(memory \$other\)\s+\(i32\.const 8\)\s+"\\01\\02"\)/)
	})

	test('the bytes are there once the module is instantiated', async () => {
		const run = await instantiate('data.wa.ts')
		assert.deepEqual(
			[16, 17, 18, 19].map((a) => run('byte', a)),
			[0x68, 0x69, 0x21, 0],
		)
		// `héllo` in UTF-8: `é` is two bytes
		assert.deepEqual(
			[32, 33, 34, 35, 36, 37, 38].map((a) => run('byte', a)),
			[0x68, 0xc3, 0xa9, 0x6c, 0x6c, 0x6f, 0],
		)
		// the other memory has its own contents, and the first one does not have them
		assert.deepEqual(
			[8, 9, 10].map((a) => run('otherByte', a)),
			[1, 2, 0],
		)
		assert.equal(run('byte', 8), 0)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
