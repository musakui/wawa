/** @import {Literal} from '#/types.d.ts' */
/** @typedef {(typeof wasmTypes)[number]} WasmType */

export const wasmTypes = /** @type {const} */ (['i32', 'i64', 'f32', 'f64'])

/**
 * What a `bits`-wide integer may be
 *
 * @param {number} bits
 */
function intRange(bits) {
	const b = BigInt(bits)
	return /** @type {const} */ ([-(2n ** (b - 1n)), 2n ** (b - 1n) - 1n])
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
			lane,
			count: 1,
			...numeric(scalar[1], +scalar[2]),
		})
	}
}

/**
 * Whether a literal of a type is a whole number or a bigint, and how large it may be
 *
 * @param {string} kind `i` or `f`
 * @param {number} bits
 */
function numeric(kind, bits) {
	return kind === 'f'
		? { int: false, big: false }
		: { int: true, big: bits === 64, range: intRange(bits) }
}
