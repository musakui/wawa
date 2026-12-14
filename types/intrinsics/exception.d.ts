/** One case of `Tag.match`: a tag, and what to make of its payload */
type MatchCase<P extends readonly unknown[], R> = readonly [
	tag: Tag<P>,
	handler: (...payload: P) => R,
]

/** An exception tag. Its type argument is the payload, e.g. `Tag.create<[code: i32]>()`. */
declare class Tag<P extends readonly unknown[]> {
	private readonly __tag: P

	/** Declare a tag. Only valid as the initializer of a module-level `const`. */
	static create<P extends readonly unknown[]>(): Tag<P>

	/**
	 * Import a tag the host makes, such as a `WebAssembly.Tag`.
	 *
	 * @param module Where it is imported from (default `"env"`)
	 * @param field What it is called there (default: the name of the variable)
	 */
	static import<P extends readonly unknown[]>(module?: string, field?: string): Tag<P>

	/** Throw the tag with its payload. Only valid as a statement. */
	static throw<P extends readonly unknown[]>(tag: Tag<P>, ...payload: P): never

	/** Handle the caught exception `e` by its tag. */
	static match<const Ps extends readonly (readonly unknown[])[], R>(
		e: unknown,
		...cases: { [K in keyof Ps]: Ps[K] extends readonly unknown[] ? MatchCase<Ps[K], R> : never }
	): R

	/** Throw the caught exception `e` again, with its payload. */
	static rethrow(e: unknown): never

	/** The tag of the last case of `Tag.match`, which takes every exception that is left. */
	static otherwise(): Tag<[]>
}
