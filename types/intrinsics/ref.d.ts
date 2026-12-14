declare const structBrand: unique symbol

/** Zero-extended 8 bits */
type u8 = i32

/** Sign-extended 8 bits */
type s8 = i32

/** Zero-extended 16 bits */
type u16 = i32

/** Sign-extended 16 bits */
type s16 = i32

type eqref = Struct | AnyArr | i31ref

type NullableRef = eqref | anyref | funcref | externref

type Fn = (...args: never[]) => unknown

/** A 31-bit integer held in a reference, so it needs no allocation */
declare class i31ref {
	private readonly name: 'i31ref'

	static from(value: i32): i31ref
	static get_s(a: i31ref | null): i32
	static get_u(a: i31ref | null): i32
}

/** A reference to a struct, an array or an `i31ref`, or to anything the host gives */
declare class anyref {
	private readonly name: 'anyref'

	static from(a: eqref): anyref
	static from(a: eqref | null): anyref | null

	static convert_extern(a: externref): anyref
	static convert_extern(a: externref | null): anyref | null
}

/** A reference to a function that the host hands in */
declare class funcref {
	private readonly name: 'funcref'

	static from(f: Fn): funcref
	static from(f: Fn | null): funcref | null
}

/** A reference to a value that the host owns and WebAssembly cannot look into */
declare class externref {
	private readonly name: 'externref'

	static convert_any(a: anyref | eqref): externref
	static convert_any(a: anyref | eqref | null): externref | null
}

declare namespace ref {
	/** Whether two references are the same. nulls are considered equal */
	function eq<T extends eqref>(a: T | null, b: T | null): i32

	/** Whether a reference is a `T` (or extends `T`) */
	function test<T extends eqref>(a: eqref | anyref | null): i32
	function test<T extends Fn>(a: funcref | null): i32

	/** The reference as a `T`, or a trap if it is null or not one */
	function cast<T extends eqref>(a: eqref | anyref | null): T
	function cast<T extends Fn>(a: funcref | null): T

	/** Whether a reference is null */
	function is_null(a: NullableRef | null): i32

	/** The reference, or a trap if it is null */
	function as_non_null<T extends NullableRef>(a: T | null): T
}
