import type { LowerContext, ValOrVoid, ValType } from '#/types.d.ts'

declare module '../types' {
	interface Hooks {
		/** The one type that all of the return types of a function are, or nothing if there is none */
		commonType(c: LowerContext, types: ValOrVoid[]): ValType | undefined
	}
}
