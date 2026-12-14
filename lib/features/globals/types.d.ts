import type { Node } from '#/ts/adapter.js'
import type { Expr, Section, ValType } from '#/types.d.ts'

/** A module-level `const` or `let` */
export interface Global {
	name: string
	type: ValType
	mutable: boolean
	exported?: string
	/** The value it starts with. An imported one has none. */
	init?: Expr
	/** Where an imported global comes from */
	from?: { module: string; field: string }
	node?: Node
}

declare module '#/types.d.ts' {
	interface Module {
		globals?: Global[]
	}

	interface Printer {
		globals?: Section
	}
}
