// The WASM value types and their instructions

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

/** Any memory, for naming one in the options of an instruction */
type AnyMemory = Memory<{ min: number; max?: number }>

/**
 * The options of a memory access.
 *
 * @template A The alignments the instruction allows, and the default is its natural one.
 */
interface MemArg<A extends number> {
	/** Byte offset added to the address */
	offset?: number
	/** Promise about address (bytes) */
	align?: A
	/** Which memory to use (default: the first) */
	memory?: AnyMemory
}

/** The options of an instruction on a whole memory */
interface MemRef {
	/** Which memory to use (default: the first) */
	memory?: AnyMemory
}

/** The options of `memory.copy`: the memories to copy to and from. Each defaults to the first. */
interface MemCopy {
	dest?: AnyMemory
	source?: AnyMemory
}

/**
 * A linear memory. Declare an imported one with `declare const`
 *
 * @template L The limits in 64 KiB pages
 */
declare class Memory<L extends { min: number; max?: number }> {
	private readonly __memory: L

	/** Declare the memory. Only valid as the initializer of a module-level `const`. */
	static create<L extends { min: number; max?: number }>(): Memory<L>
}

/** Instructions on a whole memory, which is the first one unless the options name another */
declare class memory {
	private readonly name: 'memory'

	/** The current size, in pages */
	static size(mem?: MemRef): i32

	/** Grow by a number of pages. Gives the previous size in pages, or -1 on failure. */
	static grow(pages: i32, mem?: MemRef): i32

	/** Set `length` bytes from `dest` to the low byte of `value` */
	static fill(dest: i32, value: i32, length: i32, mem?: MemRef): void

	/** Copy `length` bytes from `source` to `dest`, which may overlap */
	static copy(dest: i32, source: i32, length: i32, mem?: MemCopy): void
}

/**
 * The base of a struct. Its type argument lists the fields, and `new` takes their values: `class
 * Point extends Struct<{ readonly x: i32; y: i32 }> {}`, then `new Point({ x: ..., y: ... })`. A
 * `readonly` field is an immutable one, and the rest can be assigned.
 */
declare const Struct: {
	new <F extends object>(fields: F): F

	/**
	 * Whether two references are the same struct (`ref.eq`), not whether their fields are equal.
	 * Either may be nullable. Two nulls are the same.
	 */
	eq<T extends object>(a: T | null, b: T | null): i32
}

/** A caught exception's payload. Only `e.args[<literal>]` can be used. */
declare class Caught<P extends readonly unknown[]> {
	private readonly __caught: P
	readonly args: P
}

/** An exception tag. Its type argument is the payload, e.g. `Tag.create<[code: i32]>()`. */
declare class Tag<P extends readonly unknown[]> {
	private readonly __tag: P

	/** Declare a tag. Only valid as the initializer of a module-level `const`. */
	static create<P extends readonly unknown[]>(): Tag<P>
	/** Throw the tag with its payload. Only valid as a statement. */
	static throw<P extends readonly unknown[]>(tag: Tag<P>, ...payload: P): never
	/** A guard in the `if`/`else` chain of a `catch (e)` */
	static is<P extends readonly unknown[]>(e: unknown, tag: Tag<P>): e is Caught<P>
}

/**
 * The `i32` value type holds a 32-bit integer
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/i32}
 */
declare class i32 {
	private readonly name: 'i32'

	/**
	 * Declare a constant value (`i32`)
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
	 */
	static const(value: number): i32

	static load(addr: i32, mem?: MemArg<1 | 2 | 4>): i32
	static load8_s(addr: i32, mem?: MemArg<1>): i32
	static load8_u(addr: i32, mem?: MemArg<1>): i32
	static load16_s(addr: i32, mem?: MemArg<1 | 2>): i32
	static load16_u(addr: i32, mem?: MemArg<1 | 2>): i32
	static store(addr: i32, value: i32, mem?: MemArg<1 | 2 | 4>): void
	static store8(addr: i32, value: i32, mem?: MemArg<1>): void
	static store16(addr: i32, value: i32, mem?: MemArg<1 | 2>): void

	static add(a: i32, b: i32): i32
	static sub(a: i32, b: i32): i32
	static mul(a: i32, b: i32): i32
	static div_s(a: i32, b: i32): i32
	static div_u(a: i32, b: i32): i32
	static rem_s(a: i32, b: i32): i32
	static rem_u(a: i32, b: i32): i32

	static eqz(a: i32): i32
	static eq(a: i32, b: i32): i32
	static ne(a: i32, b: i32): i32
	static lt_s(a: i32, b: i32): i32
	static lt_u(a: i32, b: i32): i32
	static gt_s(a: i32, b: i32): i32
	static gt_u(a: i32, b: i32): i32
	static le_s(a: i32, b: i32): i32
	static le_u(a: i32, b: i32): i32
	static ge_s(a: i32, b: i32): i32
	static ge_u(a: i32, b: i32): i32

	static clz(a: i32): i32
	static ctz(a: i32): i32
	static popcnt(a: i32): i32
	static and(a: i32, b: i32): i32
	static or(a: i32, b: i32): i32
	static xor(a: i32, b: i32): i32
	static shl(a: i32, b: i32): i32
	static shr_s(a: i32, b: i32): i32
	static shr_u(a: i32, b: i32): i32
	static rotl(a: i32, b: i32): i32
	static rotr(a: i32, b: i32): i32

	static wrap_i64(a: i64): i32
	static extend8_s(a: i32): i32
	static extend16_s(a: i32): i32
	static trunc_f32_s(a: f32): i32
	static trunc_f32_u(a: f32): i32
	static trunc_f64_s(a: f64): i32
	static trunc_f64_u(a: f64): i32
	static trunc_sat_f32_s(a: f32): i32
	static trunc_sat_f32_u(a: f32): i32
	static trunc_sat_f64_s(a: f64): i32
	static trunc_sat_f64_u(a: f64): i32
	static reinterpret_f32(a: f32): i32
}

/**
 * The `i64` value type holds a 64-bit integer
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/i64}
 */
declare class i64 {
	private readonly name: 'i64'

	/**
	 * Declare a constant value (`i64`)
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
	 */
	static const(value: number | bigint): i64

	static load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): i64
	static load8_s(addr: i32, mem?: MemArg<1>): i64
	static load8_u(addr: i32, mem?: MemArg<1>): i64
	static load16_s(addr: i32, mem?: MemArg<1 | 2>): i64
	static load16_u(addr: i32, mem?: MemArg<1 | 2>): i64
	static load32_s(addr: i32, mem?: MemArg<1 | 2 | 4>): i64
	static load32_u(addr: i32, mem?: MemArg<1 | 2 | 4>): i64
	static store(addr: i32, value: i64, mem?: MemArg<1 | 2 | 4 | 8>): void
	static store8(addr: i32, value: i64, mem?: MemArg<1>): void
	static store16(addr: i32, value: i64, mem?: MemArg<1 | 2>): void
	static store32(addr: i32, value: i64, mem?: MemArg<1 | 2 | 4>): void

	static add(a: i64, b: i64): i64
	static sub(a: i64, b: i64): i64
	static mul(a: i64, b: i64): i64
	static div_s(a: i64, b: i64): i64
	static div_u(a: i64, b: i64): i64
	static rem_s(a: i64, b: i64): i64
	static rem_u(a: i64, b: i64): i64

	static eqz(a: i64): i32
	static eq(a: i64, b: i64): i32
	static ne(a: i64, b: i64): i32
	static lt_s(a: i64, b: i64): i32
	static lt_u(a: i64, b: i64): i32
	static gt_s(a: i64, b: i64): i32
	static gt_u(a: i64, b: i64): i32
	static le_s(a: i64, b: i64): i32
	static le_u(a: i64, b: i64): i32
	static ge_s(a: i64, b: i64): i32
	static ge_u(a: i64, b: i64): i32

	static clz(a: i64): i64
	static ctz(a: i64): i64
	static popcnt(a: i64): i64
	static and(a: i64, b: i64): i64
	static or(a: i64, b: i64): i64
	static xor(a: i64, b: i64): i64
	static shl(a: i64, b: i64): i64
	static shr_s(a: i64, b: i64): i64
	static shr_u(a: i64, b: i64): i64
	static rotl(a: i64, b: i64): i64
	static rotr(a: i64, b: i64): i64

	static extend8_s(a: i64): i64
	static extend16_s(a: i64): i64
	static extend32_s(a: i64): i64
	static extend_i32_s(a: i32): i64
	static extend_i32_u(a: i32): i64
	static trunc_f32_s(a: f32): i64
	static trunc_f32_u(a: f32): i64
	static trunc_f64_s(a: f64): i64
	static trunc_f64_u(a: f64): i64
	static trunc_sat_f32_s(a: f32): i64
	static trunc_sat_f32_u(a: f32): i64
	static trunc_sat_f64_s(a: f64): i64
	static trunc_sat_f64_u(a: f64): i64
	static reinterpret_f64(a: f64): i64
}

/**
 * The `f32` value type holds a 32-bit single-precision floating-point value
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/f32}
 */
declare class f32 {
	private readonly name: 'f32'

	/**
	 * Declare a constant value (`f32`)
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
	 */
	static const(value: number): f32

	static load(addr: i32, mem?: MemArg<1 | 2 | 4>): f32
	static store(addr: i32, value: f32, mem?: MemArg<1 | 2 | 4>): void

	static add(a: f32, b: f32): f32
	static sub(a: f32, b: f32): f32
	static mul(a: f32, b: f32): f32
	static div(a: f32, b: f32): f32

	static eq(a: f32, b: f32): i32
	static ne(a: f32, b: f32): i32
	static lt(a: f32, b: f32): i32
	static gt(a: f32, b: f32): i32
	static le(a: f32, b: f32): i32
	static ge(a: f32, b: f32): i32

	static abs(a: f32): f32
	static neg(a: f32): f32
	static ceil(a: f32): f32
	static floor(a: f32): f32
	static trunc(a: f32): f32
	static nearest(a: f32): f32
	static sqrt(a: f32): f32
	static min(a: f32, b: f32): f32
	static max(a: f32, b: f32): f32
	static copysign(a: f32, b: f32): f32

	static demote_f64(a: f64): f32
	static convert_i32_s(a: i32): f32
	static convert_i32_u(a: i32): f32
	static convert_i64_s(a: i64): f32
	static convert_i64_u(a: i64): f32
	static reinterpret_i32(a: i32): f32
}

/**
 * The `f64` value type holds a 64-bit double-precision floating-point value
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/f64}
 */
declare class f64 {
	private readonly name: 'f64'

	/**
	 * Declare a constant value (`f64`)
	 *
	 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Numeric/const}
	 */
	static const(value: number): f64

	static load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): f64
	static store(addr: i32, value: f64, mem?: MemArg<1 | 2 | 4 | 8>): void

	static add(a: f64, b: f64): f64
	static sub(a: f64, b: f64): f64
	static mul(a: f64, b: f64): f64
	static div(a: f64, b: f64): f64

	static eq(a: f64, b: f64): i32
	static ne(a: f64, b: f64): i32
	static lt(a: f64, b: f64): i32
	static gt(a: f64, b: f64): i32
	static le(a: f64, b: f64): i32
	static ge(a: f64, b: f64): i32

	static abs(a: f64): f64
	static neg(a: f64): f64
	static ceil(a: f64): f64
	static floor(a: f64): f64
	static trunc(a: f64): f64
	static nearest(a: f64): f64
	static sqrt(a: f64): f64
	static min(a: f64, b: f64): f64
	static max(a: f64, b: f64): f64
	static copysign(a: f64, b: f64): f64

	static promote_f32(a: f32): f64
	static convert_i32_s(a: i32): f64
	static convert_i32_u(a: i32): f64
	static convert_i64_s(a: i64): f64
	static convert_i64_u(a: i64): f64
	static reinterpret_i64(a: i64): f64
}

/**
 * The `v128` value type is a vector type representing 128-bits of packed integer or floating-point
 * data
 *
 * @see {@link https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/Value_types/v128}
 */
declare class v128 {
	private readonly name: 'v128'

	static load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8 | 16>): v128
	static store(addr: i32, value: v128, mem?: MemArg<1 | 2 | 4 | 8 | 16>): void

	/** Load one lane's worth of bytes and copy it to every lane */
	static load8_splat(addr: i32, mem?: MemArg<1>): v128
	static load16_splat(addr: i32, mem?: MemArg<1 | 2>): v128
	static load32_splat(addr: i32, mem?: MemArg<1 | 2 | 4>): v128
	static load64_splat(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

	/** Load 8 bytes and widen each lane: `load8x8_s` is eight `i8` lanes sign-extended to `i16` */
	static load8x8_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
	static load8x8_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
	static load16x4_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
	static load16x4_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
	static load32x2_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
	static load32x2_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

	/** Load into the lowest lane and zero the rest */
	static load32_zero(addr: i32, mem?: MemArg<1 | 2 | 4>): v128
	static load64_zero(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

	/** Load into one lane of `vec`, keeping the others. The lane must be a literal. */
	static load8_lane(addr: i32, vec: v128, lane: Lane16, mem?: MemArg<1>): v128
	static load16_lane(addr: i32, vec: v128, lane: Lane8, mem?: MemArg<1 | 2>): v128
	static load32_lane(addr: i32, vec: v128, lane: Lane4, mem?: MemArg<1 | 2 | 4>): v128
	static load64_lane(addr: i32, vec: v128, lane: Lane2, mem?: MemArg<1 | 2 | 4 | 8>): v128

	/** Store one lane of `vec`. The lane must be a literal. */
	static store8_lane(addr: i32, vec: v128, lane: Lane16, mem?: MemArg<1>): void
	static store16_lane(addr: i32, vec: v128, lane: Lane8, mem?: MemArg<1 | 2>): void
	static store32_lane(addr: i32, vec: v128, lane: Lane4, mem?: MemArg<1 | 2 | 4>): void
	static store64_lane(addr: i32, vec: v128, lane: Lane2, mem?: MemArg<1 | 2 | 4 | 8>): void

	static not(a: v128): v128
	static or(a: v128, b: v128): v128
	static and(a: v128, b: v128): v128
	static xor(a: v128, b: v128): v128
	static andnot(a: v128, b: v128): v128

	static bitselect(a: v128, b: v128, mask: v128): v128

	static any_true(a: v128): i32
}

/** Lane-wise instructions of every integer shape */
declare abstract class IntLanes {
	private readonly _: ''

	static add(a: v128, b: v128): v128
	static sub(a: v128, b: v128): v128
	static abs(a: v128): v128
	static neg(a: v128): v128

	static eq(a: v128, b: v128): v128
	static ne(a: v128, b: v128): v128
	static lt_s(a: v128, b: v128): v128
	static gt_s(a: v128, b: v128): v128
	static le_s(a: v128, b: v128): v128
	static ge_s(a: v128, b: v128): v128

	/** Shift every lane left by `count`, which is taken modulo the lane width */
	static shl(a: v128, count: i32): v128
	static shr_s(a: v128, count: i32): v128
	static shr_u(a: v128, count: i32): v128

	/** 1 if every lane is nonzero */
	static all_true(a: v128): i32
	/** The sign bit of each lane, as the low bits of the result */
	static bitmask(a: v128): i32
}

/** The integer shapes that compare unsigned and have `min` and `max` (all but `i64x2`) */
declare abstract class MinMaxLanes extends IntLanes {
	static lt_u(a: v128, b: v128): v128
	static gt_u(a: v128, b: v128): v128
	static le_u(a: v128, b: v128): v128
	static ge_u(a: v128, b: v128): v128

	static min_s(a: v128, b: v128): v128
	static min_u(a: v128, b: v128): v128
	static max_s(a: v128, b: v128): v128
	static max_u(a: v128, b: v128): v128
}

/** The narrow integer shapes (`i8x16` and `i16x8`), which saturate and average */
declare abstract class SatLanes extends MinMaxLanes {
	static add_sat_s(a: v128, b: v128): v128
	static add_sat_u(a: v128, b: v128): v128
	static sub_sat_s(a: v128, b: v128): v128
	static sub_sat_u(a: v128, b: v128): v128
	/** The rounding average of the unsigned lanes */
	static avgr_u(a: v128, b: v128): v128
}

/** Lane-wise instructions of every float shape */
declare abstract class FloatLanes {
	private readonly _: ''

	static add(a: v128, b: v128): v128
	static sub(a: v128, b: v128): v128
	static mul(a: v128, b: v128): v128
	static div(a: v128, b: v128): v128
	static min(a: v128, b: v128): v128
	static max(a: v128, b: v128): v128
	/** Like `min` and `max`, but a pseudo-minimum, which is just `b < a ? b : a` */
	static pmin(a: v128, b: v128): v128
	static pmax(a: v128, b: v128): v128

	static abs(a: v128): v128
	static neg(a: v128): v128
	static sqrt(a: v128): v128
	static ceil(a: v128): v128
	static floor(a: v128): v128
	static trunc(a: v128): v128
	static nearest(a: v128): v128

	static eq(a: v128, b: v128): v128
	static ne(a: v128, b: v128): v128
	static lt(a: v128, b: v128): v128
	static gt(a: v128, b: v128): v128
	static le(a: v128, b: v128): v128
	static ge(a: v128, b: v128): v128
}

/** Sixteen 8-bit integer lanes. A lane is an `i32`, narrowed on replace and extended on extract. */
declare class i8x16 extends SatLanes {
	private readonly name: 'i8x16'

	static const(
		a: number,
		b: number,
		c: number,
		d: number,
		e: number,
		f: number,
		g: number,
		h: number,
		i: number,
		j: number,
		k: number,
		l: number,
		m: number,
		n: number,
		o: number,
		p: number,
	): v128
	static splat(a: i32): v128
	static extract_lane_s(a: v128, lane: Lane16): i32
	static extract_lane_u(a: v128, lane: Lane16): i32
	static replace_lane(a: v128, lane: Lane16, value: i32): v128
	/** Pick 16 lanes from the two inputs. The lanes must be literals. */
	static shuffle(
		a: v128,
		b: v128,
		l0: Lane32,
		l1: Lane32,
		l2: Lane32,
		l3: Lane32,
		l4: Lane32,
		l5: Lane32,
		l6: Lane32,
		l7: Lane32,
		l8: Lane32,
		l9: Lane32,
		lA: Lane32,
		lB: Lane32,
		lC: Lane32,
		lD: Lane32,
		lE: Lane32,
		lF: Lane32,
	): v128
	/** Pick each lane of `a` by the index in the matching lane of `indexes`, or 0 if it is 16 or more */
	static swizzle(a: v128, indexes: v128): v128

	/** The number of set bits in each lane */
	static popcnt(a: v128): v128
	/** Narrow two `i16x8` vectors to one, saturating each lane */
	static narrow_i16x8_s(a: v128, b: v128): v128
	static narrow_i16x8_u(a: v128, b: v128): v128
}

/** Eight 16-bit integer lanes. A lane is an `i32`, narrowed on replace and extended on extract. */
declare class i16x8 extends SatLanes {
	private readonly name: 'i16x8'

	static const(
		a: number,
		b: number,
		c: number,
		d: number,
		e: number,
		f: number,
		g: number,
		h: number,
	): v128
	static splat(a: i32): v128
	static extract_lane_s(a: v128, lane: Lane8): i32
	static extract_lane_u(a: v128, lane: Lane8): i32
	static replace_lane(a: v128, lane: Lane8, value: i32): v128

	static mul(a: v128, b: v128): v128
	/** The Q15 fixed-point product, rounded and saturated */
	static q15mulr_sat_s(a: v128, b: v128): v128

	/** Narrow two `i32x4` vectors to one, saturating each lane */
	static narrow_i32x4_s(a: v128, b: v128): v128
	static narrow_i32x4_u(a: v128, b: v128): v128
	/** Widen the low or high half of an `i8x16` */
	static extend_low_i8x16_s(a: v128): v128
	static extend_low_i8x16_u(a: v128): v128
	static extend_high_i8x16_s(a: v128): v128
	static extend_high_i8x16_u(a: v128): v128
	/** Multiply the low or high halves of two `i8x16` vectors, widening the result */
	static extmul_low_i8x16_s(a: v128, b: v128): v128
	static extmul_low_i8x16_u(a: v128, b: v128): v128
	static extmul_high_i8x16_s(a: v128, b: v128): v128
	static extmul_high_i8x16_u(a: v128, b: v128): v128
	/** Add adjacent pairs of an `i8x16`, widening the result */
	static extadd_pairwise_i8x16_s(a: v128): v128
	static extadd_pairwise_i8x16_u(a: v128): v128
}

/** Four 32-bit integer lanes */
declare class i32x4 extends MinMaxLanes {
	private readonly name: 'i32x4'

	static const(a: number, b: number, c: number, d: number): v128
	static splat(a: i32): v128
	static extract_lane(a: v128, lane: Lane4): i32
	static replace_lane(a: v128, lane: Lane4, value: i32): v128

	static mul(a: v128, b: v128): v128
	/** Multiply the `i16x8` lanes of both inputs and add adjacent products */
	static dot_i16x8_s(a: v128, b: v128): v128

	static extend_low_i16x8_s(a: v128): v128
	static extend_low_i16x8_u(a: v128): v128
	static extend_high_i16x8_s(a: v128): v128
	static extend_high_i16x8_u(a: v128): v128
	static extmul_low_i16x8_s(a: v128, b: v128): v128
	static extmul_low_i16x8_u(a: v128, b: v128): v128
	static extmul_high_i16x8_s(a: v128, b: v128): v128
	static extmul_high_i16x8_u(a: v128, b: v128): v128
	static extadd_pairwise_i16x8_s(a: v128): v128
	static extadd_pairwise_i16x8_u(a: v128): v128

	/** Convert `f32x4` lanes to integers, saturating, with NaN as 0 */
	static trunc_sat_f32x4_s(a: v128): v128
	static trunc_sat_f32x4_u(a: v128): v128
	/** Convert the two `f64x2` lanes to integers, saturating, with the upper two lanes set to 0 */
	static trunc_sat_f64x2_s_zero(a: v128): v128
	static trunc_sat_f64x2_u_zero(a: v128): v128
}

/** Two 64-bit integer lanes */
declare class i64x2 extends IntLanes {
	private readonly name: 'i64x2'

	static const(a: number | bigint, b: number | bigint): v128
	static splat(a: i64): v128
	static extract_lane(a: v128, lane: Lane2): i64
	static replace_lane(a: v128, lane: Lane2, value: i64): v128

	static mul(a: v128, b: v128): v128

	static extend_low_i32x4_s(a: v128): v128
	static extend_low_i32x4_u(a: v128): v128
	static extend_high_i32x4_s(a: v128): v128
	static extend_high_i32x4_u(a: v128): v128
	static extmul_low_i32x4_s(a: v128, b: v128): v128
	static extmul_low_i32x4_u(a: v128, b: v128): v128
	static extmul_high_i32x4_s(a: v128, b: v128): v128
	static extmul_high_i32x4_u(a: v128, b: v128): v128
}

/** Four 32-bit float lanes */
declare class f32x4 extends FloatLanes {
	private readonly name: 'f32x4'

	static const(a: number, b: number, c: number, d: number): v128
	static splat(a: f32): v128
	static extract_lane(a: v128, lane: Lane4): f32
	static replace_lane(a: v128, lane: Lane4, value: f32): v128

	/** Convert `i32x4` lanes, signed or unsigned */
	static convert_i32x4_s(a: v128): v128
	static convert_i32x4_u(a: v128): v128
	/** Convert the two `f64x2` lanes, with the upper two lanes set to 0 */
	static demote_f64x2_zero(a: v128): v128
}

/** Two 64-bit float lanes */
declare class f64x2 extends FloatLanes {
	private readonly name: 'f64x2'

	static const(a: number, b: number): v128
	static splat(a: f64): v128
	static extract_lane(a: v128, lane: Lane2): f64
	static replace_lane(a: v128, lane: Lane2, value: f64): v128

	/** Convert the low two `i32x4` lanes, signed or unsigned */
	static convert_low_i32x4_s(a: v128): v128
	static convert_low_i32x4_u(a: v128): v128
	/** Convert the low two `f32x4` lanes */
	static promote_low_f32x4(a: v128): v128
}
