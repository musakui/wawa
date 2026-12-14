import type { Node } from '#/ts/adapter.js'
import type { LowerContext, Section } from '#/types.d.ts'

interface MemoryDecl {
	name: string
	min: number
	max?: number
	exported?: string
	from?: { module: string; field: string }
	node?: Node
}

declare module '../types' {
	interface ArgKinds {
		/** The `{ offset, align, memory }` of an access: the alignments allowed, and the memory options */
		memory: {
			spec: { memarg: readonly number[]; memories: readonly string[] }
			result: ArgResult
		}
	}

	interface ArgResult {
		/** The memories it names, when not the default one */
		mem?: string[]
		/** Memory access attributes (e.g. `offset=8`) */
		attrs?: string[]
	}
}

declare module '#/types.d.ts' {
	interface OpExpr {
		/** Memories used, when not the default one */
		mem?: string[]
	}

	interface Module {
		memories?: MemoryDecl[]
	}

	interface Printer {
		memories?: Section
	}
}
