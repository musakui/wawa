declare const arrBrand: unique symbol
declare const mutBrand: unique symbol

/** The element type of an array */
type ArrElem<T> = T extends ConstArr<infer E> ? E : never

/** An array whose elements cannot be assigned. */
interface ConstArr<E> {
	readonly [arrBrand]: E
	/** The number of elements. `array.len(a)` is the same. */
	readonly length: i32
}

/** An array whose elements can be assigned. */
interface Arr<E> extends ConstArr<E> {
	readonly [mutBrand]: never
}

declare namespace Arr {
	/** Makes an array of `length` elements, each `value`. */
	function create<T extends ConstArr<unknown>>(value: ArrElem<T>, length: i32): T
}

declare namespace array {
	/** Makes an array of `length` elements, each at its default: zero, or null. */
	function new_default<T extends ConstArr<unknown>>(length: i32): T

	/** Makes an array of the elements, in order */
	function new_fixed<T extends ConstArr<unknown>>(...items: ArrElem<T>[]): T

	/** The number of elements */
	function len(a: ConstArr<unknown>): i32

	/** An element. Traps if out of range. */
	function get<E>(a: ConstArr<E>, index: i32): E

	/** Assigns an element. Traps if out of range. A packed element keeps the low bits. */
	function set<E>(a: Arr<E>, index: i32, value: E): void

	/** Assigns `value` to `count` elements from `index` */
	function fill<E>(a: Arr<E>, index: i32, value: E, count: i32): void

	/** Copies `count` elements. The two ranges may overlap. */
	function copy<E>(
		dest: Arr<E>,
		destIndex: i32,
		source: ConstArr<E>,
		sourceIndex: i32,
		count: i32,
	): void

	/** Makes an array of `length` elements from the bytes of a passive segment. */
	function new_data<T extends ConstArr<unknown>>(segment: PassiveData, offset: i32, length: i32): T

	/** Fills `count` elements from `index` with the bytes of a passive segment. */
	function init_data<E>(a: Arr<E>, index: i32, segment: PassiveData, offset: i32, count: i32): void
}
