import type { FunctionDeclaration, Node } from '#/ts/adapter.js'
import type { ValType } from '#/types.d.ts'

/** A function the module gets from outside */
export interface Import {
	module: string
	field: string
	name: string
	params: ValType[]
	results: ValType[]
	/** The function type it is declared as */
	type?: string
	node?: Node
}

declare module '#/types.d.ts' {
	interface Module {
		imports?: Import[]
	}

	interface LowerContext {
		/** Imported functions from other `.wa.ts` files, keyed by their declaration */
		importedFuncs?: Map<FunctionDeclaration, string>
	}
}
