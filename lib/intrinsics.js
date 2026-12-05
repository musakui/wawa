/** @typedef {(typeof namespaces)[number]} Namespace */
/** @typedef {(typeof wasmTypes)[number]} WasmType */
/** @typedef {(typeof scalarTypes)[number]} ScalarType */
/** @typedef {(typeof laneShapeNames)[number]} LaneShape */

/** The numeric value types. They are also the lane types of `v128`. */
export const scalarTypes = /** @type {const} */ (['i32', 'i64', 'f32', 'f64'])

/** The WASM value types. */
export const wasmTypes = /** @type {const} */ ([...scalarTypes, 'v128'])

/** The SIMD lane shapes, which namespaces instructions that all operate on `v128`. */
export const laneShapeNames = /** @type {const} */ ([
	'i8x16',
	'i16x8',
	'i32x4',
	'i64x2',
	'f32x4',
	'f64x2',
])

/** Classes whose statics are instructions and that are neither value types nor lane shapes */
export const instructionClasses = /** @type {const} */ (['memory'])

/** Every class whose statics are instructions. */
export const namespaces = /** @type {const} */ ([
	...wasmTypes,
	...laneShapeNames,
	...instructionClasses,
])

export const helperClasses = /** @type {const} */ (['Tag', 'Caught', 'Memory'])

export const laneBases = /** @type {const} */ ([
	'IntLanes',
	'MinMaxLanes',
	'SatLanes',
	'FloatLanes',
])

/** The static method that creates a constant from literals. The only special-cased instruction. */
export const CONST = 'const'

/**
 * What a `bits`-wide integer may be: signed, or (with `unsigned`) as large as an unsigned one
 *
 * @param {bigint} bits
 * @param {boolean} [unsigned]
 * @returns {[bigint, bigint]}
 */
const intRange = (bits, unsigned) => [
	-(2n ** (bits - 1n)), //
	unsigned ? 2n ** bits - 1n : 2n ** (bits - 1n) - 1n,
]

/** What each literal passed to `<type>.const(...)` may be. */
export const literals = {
	i32: { integer: true, bigint: false, range: intRange(32n) },
	i64: { integer: true, bigint: true, range: intRange(64n) },
	f32: { integer: false, bigint: false },
	f64: { integer: false, bigint: false },
}

/**
 * How a lane shape's `const` is laid out: `count` literals, each of type `lane`. `range` narrows
 * what a literal may be, for lanes narrower than their scalar type
 *
 * @type {Record<LaneShape, { lane: ScalarType; count: number; range?: [bigint, bigint] }>}
 */
export const laneShapes = {
	i8x16: { lane: 'i32', count: 16, range: intRange(8n, true) },
	i16x8: { lane: 'i32', count: 8, range: intRange(16n, true) },
	i32x4: { lane: 'i32', count: 4 },
	i64x2: { lane: 'i64', count: 2 },
	f32x4: { lane: 'f32', count: 4 },
	f64x2: { lane: 'f64', count: 2 },
}

/**
 * The literals `<namespace>.const(...)` takes
 *
 * @param {string} ns
 */
export function constShape(ns) {
	const scalar = scalarTypes.find((t) => t === ns)
	if (scalar) return { lane: scalar, count: 1 }
	const shape = laneShapeNames.find((s) => s === ns)
	return shape && laneShapes[shape]
}
