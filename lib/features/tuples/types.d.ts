import type { ArrayBindingPattern, FunctionDeclaration, VariableDeclaration } from '#/ts/adapter.js'
import type { Expr, LowerContext, Stmt, ValType } from '#/types.d.ts'

declare module '../types' {
	interface Hooks {
		/** The results of a function declared with a tuple return type, if it is one */
		tupleResults(
			c: LowerContext,
			decl: FunctionDeclaration,
			report?: boolean,
		): ValType[] | undefined
		/** `const [a, b] = f()` */
		destructure(
			c: LowerContext,
			decl: VariableDeclaration,
			pattern: ArrayBindingPattern,
			out: Stmt[],
		): void
	}
}

declare module '#/types.d.ts' {
	interface ExprKinds {
		/** `[a, b]`. Only valid as a `return` value, where it becomes several results. */
		tuple: { kind: 'tuple'; items: Expr[] }
	}

	interface StmtKinds {
		/** `const [a, , c] = f()`. A `null` target is a hole, and its value is dropped. */
		destructure: { kind: 'destructure'; targets: (string | null)[]; value: Expr }
	}

	interface FnState {
		/** The declared results, when the function returns a tuple */
		tuple?: ValType[]
	}
}
