import type { Node, Param, Section, Stmt, ValType } from '#/types.d.ts'

interface TagDecl {
	name: string
	params: ValType[]
	exported?: string
	/** Where an imported tag comes from */
	from?: { module: string; field: string }
	node?: Node
}

declare module '#/types.d.ts' {
	interface Module {
		tags?: TagDecl[]
	}

	interface StmtKinds {
		try: {
			kind: 'try'
			/** Makes the labels the printer needs unique within the function */
			id: number
			body: Stmt[]
			/** In source order. Each one's `locals` receive the tag's payload. */
			handlers: { tag: string; locals: Param[]; body: Stmt[]; exn?: string }[]
			catchAll?: { body: Stmt[]; exn?: string }
		}
	}

	interface Printer {
		tags?: Section
	}

	interface FnState {
		/** Catch bindings in scope, by symbol id */
		catchVars?: Set<number>
		/** The handler being lowered for each catch binding, if any */
		caught?: Map<number, { locals: Param[]; exn?: Param }>
	}
}
