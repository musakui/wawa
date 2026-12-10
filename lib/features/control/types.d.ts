import type { Expr, Stmt } from '#/types.d.ts'

declare module '#/types.d.ts' {
	interface StmtKinds {
		block: { kind: 'block'; label: string; body: Stmt[] }
		loop: { kind: 'loop'; label: string; body: Stmt[] }
		br: { kind: 'br'; label: string; cond?: Expr }
		if: { kind: 'if'; cond: Expr; consequent: Stmt[]; alternate: Stmt[] }
	}

	interface FnState {
		/** What `break` and `continue` can jump out of, innermost last. */
		loops: { brk: string; cont?: string; names: string[] }[]

		labels: number
	}
}
