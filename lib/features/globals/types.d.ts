import type { Symbol as TsSymbol, Node } from '#/ts/adapter.js'
import type { Expr, LowerContext, Section, ValType } from '#/types.d.ts'

/** A module-level `const` or `let` */
export interface Global {
	name: string
	type: ValType
	mutable: boolean
	exported?: string
	init: Expr
	node?: Node
}

declare module '../types' {
	interface Hooks {
		/** A name that is not a variable, which a feature may give a meaning to */
		reference(c: LowerContext, node: Node, symbol: TsSymbol): Expr | undefined
	}

	interface Feature {
		/** Lowering of the module-level declarations it adds, by `SyntaxKind` */
		declarations?: [number, (c: LowerContext, node: Node) => boolean | void][]
	}
}

declare module '#/types.d.ts' {
	interface Module {
		globals?: Global[]
	}

	interface LowerContext {
		/** How the module-level declarations that features add are lowered */
		declarations: Map<number, ((c: LowerContext, node: Node) => boolean | void)[]>
	}

	interface Printer {
		globals?: Section
	}
}
