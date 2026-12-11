/** The indexes of a payload: `0 | 1` for a tuple of two. The keys of a tuple are strings of them. */
type PayloadIndex<P> = keyof P extends infer K
	? K extends `${infer N extends number}`
		? N
		: never
	: never

/** A caught exception, which `Tag.is` says the tag of and `Tag.arg` reads the payload of */
declare class Caught<P extends readonly unknown[]> {
	private readonly __caught: P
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

	/** A value of the payload of a caught exception. `index` is a literal. */
	static arg<P extends readonly unknown[], I extends number>(
		e: Caught<P>,
		index: I & PayloadIndex<P>,
	): P[`${I}` & keyof P]
}
