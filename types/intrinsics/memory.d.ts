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
 * A linear memory
 *
 * @template L The limits in 64 KiB pages
 */
declare class Memory<L extends { min: number; max?: number }> {
	private readonly __memory: L

	/** Define a memory */
	static create<L extends { min: number; max?: number }>(): Memory<L>

	/** Import a memory */
	static import<L extends { min: number; max?: number }>(module?: string, field?: string): Memory<L>
}

declare namespace Instructions {
	/** Instructions on a whole memory, which is the first one unless the options name another */
	namespace memory {
		/** The current size, in pages */
		function size(mem?: MemRef): i32

		/** Grow by a number of pages. Gives the previous size in pages, or -1 on failure. */
		function grow(pages: i32, mem?: MemRef): i32

		/** Set `length` bytes from `dest` to the low byte of `value` */
		function fill(dest: i32, value: i32, length: i32, mem?: MemRef): void

		/** Copy `length` bytes from `source` to `dest`, which may overlap */
		function copy(dest: i32, source: i32, length: i32, mem?: MemCopy): void

		/**
		 * Copy `length` bytes of a passive segment, from `offset` in it, to `dest`. Traps if either
		 * range is out of bounds, or if the segment was dropped and the range is not empty.
		 */
		function init(dest: i32, segment: PassiveData, offset: i32, length: i32, mem?: MemRef): void
	}

	namespace i32 {
		function load(addr: i32, mem?: MemArg<1 | 2 | 4>): i32
		function load8_s(addr: i32, mem?: MemArg<1>): i32
		function load8_u(addr: i32, mem?: MemArg<1>): i32
		function load16_s(addr: i32, mem?: MemArg<1 | 2>): i32
		function load16_u(addr: i32, mem?: MemArg<1 | 2>): i32
		function store(addr: i32, value: i32, mem?: MemArg<1 | 2 | 4>): void
		function store8(addr: i32, value: i32, mem?: MemArg<1>): void
		function store16(addr: i32, value: i32, mem?: MemArg<1 | 2>): void
	}

	namespace i64 {
		function load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): i64
		function load8_s(addr: i32, mem?: MemArg<1>): i64
		function load8_u(addr: i32, mem?: MemArg<1>): i64
		function load16_s(addr: i32, mem?: MemArg<1 | 2>): i64
		function load16_u(addr: i32, mem?: MemArg<1 | 2>): i64
		function load32_s(addr: i32, mem?: MemArg<1 | 2 | 4>): i64
		function load32_u(addr: i32, mem?: MemArg<1 | 2 | 4>): i64
		function store(addr: i32, value: i64, mem?: MemArg<1 | 2 | 4 | 8>): void
		function store8(addr: i32, value: i64, mem?: MemArg<1>): void
		function store16(addr: i32, value: i64, mem?: MemArg<1 | 2>): void
		function store32(addr: i32, value: i64, mem?: MemArg<1 | 2 | 4>): void
	}

	namespace f32 {
		function load(addr: i32, mem?: MemArg<1 | 2 | 4>): f32
		function store(addr: i32, value: f32, mem?: MemArg<1 | 2 | 4>): void
	}

	namespace f64 {
		function load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): f64
		function store(addr: i32, value: f64, mem?: MemArg<1 | 2 | 4 | 8>): void
	}

	namespace v128 {
		function load(addr: i32, mem?: MemArg<1 | 2 | 4 | 8 | 16>): v128
		function store(addr: i32, value: v128, mem?: MemArg<1 | 2 | 4 | 8 | 16>): void

		/** Load one lane's worth of bytes and copy it to every lane */
		function load8_splat(addr: i32, mem?: MemArg<1>): v128
		function load16_splat(addr: i32, mem?: MemArg<1 | 2>): v128
		function load32_splat(addr: i32, mem?: MemArg<1 | 2 | 4>): v128
		function load64_splat(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

		/** Load 8 bytes and widen each lane: `load8x8_s` is eight `i8` lanes sign-extended to `i16` */
		function load8x8_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
		function load8x8_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
		function load16x4_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
		function load16x4_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
		function load32x2_s(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128
		function load32x2_u(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

		/** Load into the lowest lane and zero the rest */
		function load32_zero(addr: i32, mem?: MemArg<1 | 2 | 4>): v128
		function load64_zero(addr: i32, mem?: MemArg<1 | 2 | 4 | 8>): v128

		/** Load into one lane of `vec`, keeping the others. The lane must be a literal. */
		function load8_lane(addr: i32, vec: v128, lane: Lane16, mem?: MemArg<1>): v128
		function load16_lane(addr: i32, vec: v128, lane: Lane8, mem?: MemArg<1 | 2>): v128
		function load32_lane(addr: i32, vec: v128, lane: Lane4, mem?: MemArg<1 | 2 | 4>): v128
		function load64_lane(addr: i32, vec: v128, lane: Lane2, mem?: MemArg<1 | 2 | 4 | 8>): v128

		/** Store one lane of `vec`. The lane must be a literal. */
		function store8_lane(addr: i32, vec: v128, lane: Lane16, mem?: MemArg<1>): void
		function store16_lane(addr: i32, vec: v128, lane: Lane8, mem?: MemArg<1 | 2>): void
		function store32_lane(addr: i32, vec: v128, lane: Lane4, mem?: MemArg<1 | 2 | 4>): void
		function store64_lane(addr: i32, vec: v128, lane: Lane2, mem?: MemArg<1 | 2 | 4 | 8>): void
	}
}

import memory = Instructions.memory
