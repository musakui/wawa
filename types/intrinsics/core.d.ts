type Integer = number

declare namespace Instructions {
	/**
	 * The `i32` value type holds a 32-bit integer
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/i32}
	 */
	class i32 {
		private readonly name: 'i32'

		/**
		 * Declare a constant value (`i32`)
		 *
		 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
		 */
		static const(value: Integer): i32
	}

	/**
	 * The `i64` value type holds a 64-bit integer
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/i64}
	 */
	class i64 {
		private readonly name: 'i64'

		/**
		 * Declare a constant value (`i64`)
		 *
		 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
		 */
		static const(value: Integer | bigint): i64
	}

	/**
	 * The `f32` value type holds a 32-bit single-precision floating-point value
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/f32}
	 */
	class f32 {
		private readonly name: 'f32'

		/**
		 * Declare a constant value (`f32`)
		 *
		 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
		 */
		static const(value: number): f32
	}

	/**
	 * The `f64` value type holds a 64-bit double-precision floating-point value
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/f64}
	 */
	class f64 {
		private readonly name: 'f64'

		/**
		 * Declare a constant value (`f64`)
		 *
		 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
		 */
		static const(value: number): f64
	}
}

import i32 = Instructions.i32
import i64 = Instructions.i64
import f32 = Instructions.f32
import f64 = Instructions.f64
