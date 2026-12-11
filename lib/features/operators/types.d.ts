import type { Node } from '#/ts/adapter.js'
import type { Expr, LowerContext } from '#/types.d.ts'

declare module '../types' {
	interface Hooks {
		/** The condition of an `if`, `while` or `for` when it is not a value */
		condition(c: LowerContext, node: Node): Expr | undefined
	}
}

declare module '#/types.d.ts' {
	interface ExprKinds {
		/** `cond ? a : b` */
		cond: { kind: 'cond'; cond: Expr; consequent: Expr; alternate: Expr }
	}
}
