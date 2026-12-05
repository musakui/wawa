import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { programs, rejectedPrograms } from '../support.js'

describe('simd', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('simd', async () => {
		const run = await instantiate('simd.wa.ts')
		assert.equal(run('any_positive', 1), 1)
		assert.equal(run('any_positive', -5), 0)
		assert.equal(run('mixed', 4), 1)
		assert.equal(run('wide_lanes'), 1)
	})

	test('simd lane-wise instructions', async () => {
		const run = await instantiate('simd.wa.ts')
		// 255 saturated, and 300 wrapped to 44
		assert.equal(run('saturate'), 255 + 44 * 1000)
		// unsigned, -1 is the larger one
		assert.equal(run('minimums'), 1 * 1000 + -1)
		assert.equal(run('shifts', -16), 0x0fffffff + -1)
		// the sign bits of lanes 0 and 2 are 0b101, not every lane is nonzero, and some are
		assert.equal(run('masks'), 5 * 100 + 1 * 10 + 0 + 1)
		// 2.5 rounds to even, then 5, then the square root of 16
		assert.equal(run('rounding'), 2 + 5 + 4)
		// 1e10 saturates, -3.9 truncates towards zero, and 7 converts exactly. The sum wraps in an i32.
		assert.equal(run('conversions'), (2147483647 + -3 + 7) | 0)
		assert.equal(run('widening'), -2 + 24 + 40000)
		assert.equal(run('narrowed'), 127 + -128)
		// lane 2 asks for index 99, which is past the end, so it is 0 and adds nothing
		assert.equal(run('swizzled'), 13 + 10 * 1000)
		assert.equal(run('popcount'), 3)
		assert.equal(run('absolute'), 5n)
	})

	test('simd lane immediates', async () => {
		const run = await instantiate('simd.wa.ts')
		assert.equal(run('lane_swap', 3, 4), 7)
		assert.equal(run('float_lane', 2), 6)
		// lane 3 is -2 read as unsigned (65534), lane 0 is -1 read as signed
		assert.equal(run('narrow_lanes', -1), 65534 - 1)
		// lane 0 of the reversed vector is the 255 byte, read as unsigned and as signed
		assert.equal(run('reversed'), 255 - 1)
		assert.match(wat('simd.wa.ts'), /\(i32x4\.extract_lane 2 \(local\.get \$v\)\)/)
		assert.match(wat('simd.wa.ts'), /\(i8x16\.shuffle 15 14 13/)
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
