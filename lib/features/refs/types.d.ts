import type { Node } from '#/ts/adapter.js'
import type { Expr, LowerContext, ValidExpr, ValType } from '#/types.d.ts'
import type { PackedType } from '#/lower/context.js'

declare module '../types' {
	interface Hooks {
		/** The nearest reference type that both `a` and `b` are */
		join(c: LowerContext, a: ValType, b: ValType): ValType | undefined
		/** A reference as the value of `node`, checked against the type its use asks for. */
		value(c: LowerContext, node: Node, e: ValidExpr): Expr | undefined
		/** A value that TypeScript knows to be of a narrower type than the one it was lowered to */
		narrow(c: LowerContext, node: Node, e: ValidExpr): Expr | undefined
	}
}

export interface Field {
	name: string
	type: ValType
	mutable: boolean
	packed?: { storage: PackedType; sign: 's' | 'u' }
}
