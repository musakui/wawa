interface Struct {
	readonly [structBrand]?: never
}

declare namespace Struct {
	/** Makes a struct. Every field is given, in the order they are declared. */
	function create<T extends Struct>(fields?: T): T
}

declare namespace struct {
	/** A field. A packed one is zero-extended or sign-extended as its type says. */
	function get<T extends Struct, K extends keyof T>(s: T, field: K): T[K]

	/** A packed field, sign-extended whatever its type says */
	function get_s<T extends Struct, K extends keyof T>(s: T, field: K): T[K]

	/** A packed field, zero-extended whatever its type says */
	function get_u<T extends Struct, K extends keyof T>(s: T, field: K): T[K]

	/** Assigns a field that is not `readonly`. A packed field keeps the low bits. */
	function set<T extends Struct, K extends MutableFieldOf<T>>(s: T, field: K, value: T[K]): void
}

/** The names of the fields of a struct that are not `readonly`. */
type MutableFieldOf<T> = {
	[K in keyof T]-?: IfEq<{ [Q in K]: T[K] }, { -readonly [Q in K]: T[K] }, K>
}[keyof T]

type IfEq<X, Y, T> = (<U>() => U extends X ? 1 : 2) extends <U>() => U extends Y ? 1 : 2 ? T : never
