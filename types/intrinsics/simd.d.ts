/** A lane index of a two-lane shape */
type Lane2 = 0 | 1
/** A lane index of a four-lane shape */
type Lane4 = Lane2 | 2 | 3
/** A lane index of an eight-lane shape */
type Lane8 = Lane4 | 4 | 5 | 6 | 7
/** A lane index of a sixteen-lane shape */
type Lane16 = Lane8 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15
/** A lane of either input of a shuffle: 0-15 are from the first, 16-31 from the second */
type Lane32 = Lane16 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31

declare namespace Instructions {
	/**
	 * `v128` is a vector type representing 128-bits of packed integer or floating-point data
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/v128}
	 */
	class v128 {
		private readonly name: 'v128'

		static not(a: v128): v128
		static or(a: v128, b: v128): v128
		static and(a: v128, b: v128): v128
		static xor(a: v128, b: v128): v128
		static andnot(a: v128, b: v128): v128

		static bitselect(a: v128, b: v128, mask: v128): v128

		static any_true(a: v128): i32
	}
}

import v128 = Instructions.v128
