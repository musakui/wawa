import type { Expression, Node, PropertyAccessExpression } from '#/ts/adapter.js'
import type {
	Expr,
	LowerContext,
	Module,
	Packed,
	Sexp,
	Stmt,
	ValidExpr,
	ValType,
} from '#/types.d.ts'

/** A struct type. Fields are listed in declaration order, which is their index. */
export interface StructDecl {
	name: string
	/** The struct it extends, whose fields come first in its own */
	parent?: string
	fields: { name: string; type: ValType; mutable: boolean; packed?: Packed }[]
	node?: Node
}

declare module '../types' {
	interface Hooks {
		/** The nearest reference type that both `a` and `b` are */
		join(c: LowerContext, a: ValType, b: ValType): ValType | undefined
		/** A value that TypeScript knows to be of a narrower type than the one it was lowered to */
		narrow(c: LowerContext, node: Node, e: ValidExpr): Expr | undefined
		/** A reference as the value of `node`, checked against the type its use asks for. */
		value(c: LowerContext, node: Node, e: ValidExpr): Expr | undefined
	}

	interface CallForm {
		/** The call may initialize a module-level `const` or `let` */
		constant?: boolean
	}
}

declare module '#/types.d.ts' {
	interface Module {
		structs?: StructDecl[]
	}

	interface OpExpr {
		/** Allowed in a module-level initializer, as long as its operands are constants too */
		constant?: boolean
	}

	interface Printer {
		/** Type definitions, and whether they refer to each other, which needs a `rec` group */
		types?(m: Module): { defs: Sexp[]; linked: boolean }
	}
}
