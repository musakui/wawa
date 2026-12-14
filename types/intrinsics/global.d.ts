type ImportedGlobal = i32 | i64 | f32 | f64 | v128 | externref | funcref | null

declare class Global {
	private readonly __global: never

	/**
	 * Import a global of type `T`.
	 *
	 * @param module Where it is imported from (default `"env"`)
	 * @param field What it is called there (default: the name of the variable)
	 */
	static import<T extends ImportedGlobal>(module?: string, field?: string): T
}
