interface Struct {
	readonly [structBrand]?: never
}

declare namespace Struct {
	/** Makes a struct. Every field is given, in the order they are declared. */
	function create<T extends Struct>(fields?: T): T
}

type IfEquals<X, Y, Then> =
	(<U>() => U extends X ? 1 : 2) extends <U>() => U extends Y ? 1 : 2 ? Then : never

/** The names of the fields of a struct that are not `readonly`. The brand is, so it is left out. */
type MutableFieldOf<T> = {
	[K in keyof T]-?: IfEquals<{ [Q in K]: T[K] }, { -readonly [Q in K]: T[K] }, K>
}[keyof T]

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
