import type { Node } from '#/ts/adapter.js'
import type { Expr, LowerContext, ValOrVoid, ValType } from '#/types.d.ts'

declare module '../types' {
	interface Hooks {
		/** The condition of an `if`, `while` or `for` when it is not a value */
		condition(c: LowerContext, node: Node): Expr | undefined

		/** The one type that all of the return types of a function are, or nothing if there is none */
		commonType(c: LowerContext, types: ValOrVoid[]): ValType | undefined
	}
}

declare module '#/types.d.ts' {
	interface ExprKinds {
		/** `cond ? a : b` */
		cond: { kind: 'cond'; cond: Expr; then_e: Expr; else_e: Expr }
	}
}
