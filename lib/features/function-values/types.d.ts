import type { CallExpression, FunctionDeclaration, Node } from '#/ts/adapter.js'
import type { FuncSig, Expr, LowerContext, Section } from '#/types.d.ts'

declare module '../types' {
	interface Hooks {
		/** A function used as a value */
		functionValue(c: LowerContext, decl: FunctionDeclaration, node: Node): Expr
		/** A call of a function value, or nothing if `call` does not call one */
		indirectCall(c: LowerContext, call: CallExpression): Expr | undefined
	}
}

declare module '#/types.d.ts' {
	interface Module {
		/** The function types used as values */
		sigs?: FuncSig[]
		/** Functions whose reference is taken with `ref.func` */
		refFuncs?: string[]
	}

	interface Printer {
		/** Element segments, after the globals */
		elems?: Section
	}
}
