/** @import {Literal} from '#/types.d.ts' */
/** @typedef {(typeof wasmTypes)[number]} WasmType */

export const wasmTypes = /** @type {const} */ (['i32', 'i64', 'f32', 'f64', 'v128'])

/**
 * What a `bits`-wide integer may be
 *
 * @param {number} bits
 * @param {boolean} [unsigned]
 */
function intRange(bits, unsigned) {
	const b = BigInt(bits)
	return /** @type {const} */ ([-(2n ** (b - 1n)), 2n ** (unsigned ? b : b - 1n) - 1n])
}

/**
 * The literals that a group makes
 *
 * @param {string} group
 */
export function literalLayout(group) {
	const scalar = /^([if])(32|64)$/.exec(group)
	if (scalar) {
		const lane = /** @type {'i32' | 'i64' | 'f32' | 'f64'} */ (group)
		return /** @type {Literal} */ ({
			name: 'const',
			lane,
			count: 1,
			...numeric(scalar[1], +scalar[2]),
		})
	}

	const shape = /^([if])(8|16|32|64)x(\d+)$/.exec(group)
	if (shape) {
		const [, kind, bits, count] = shape
		return /** @type {Literal} */ ({
			name: 'of',
			lane: kind + Math.max(+bits, 32),
			count: +count,
			shape: group,
			...numeric(kind, +bits, +bits < 32),
		})
	}
}

/**
 * Whether a literal of a type is a whole number or a bigint, and how large it may be
 *
 * @param {string} kind `i` or `f`
 * @param {number} bits
 * @param {boolean} [unsigned]
 */
function numeric(kind, bits, unsigned) {
	return kind === 'f'
		? { int: false, big: false }
		: { int: true, big: bits === 64, range: intRange(bits, unsigned) }
}
