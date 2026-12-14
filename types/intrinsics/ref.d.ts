declare const structBrand: unique symbol

/** Zero-extended 8 bits */
type u8 = i32

/** Sign-extended 8 bits */
type s8 = i32

/** Zero-extended 16 bits */
type u16 = i32

/** Sign-extended 16 bits */
type s16 = i32

type eqref = Struct | AnyArr

declare namespace ref {
	/** Whether two references are the same. nulls are considered equal */
	function eq<T extends eqref>(a: T | null, b: T | null): i32

	/** Whether a reference is a `T` (or extends `T`) */
	function test<T extends eqref>(a: eqref | null): i32

	/** The reference as a `T`, or a trap if it is null or not one */
	function cast<T extends eqref>(a: eqref | null): T

	/** Whether a reference is null */
	function is_null(a: eqref | null): i32

	/** The reference, or a trap if it is null */
	function as_non_null<T extends eqref>(a: T | null): T
}
