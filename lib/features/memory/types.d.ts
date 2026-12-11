import type {
	CallExpression,
	Identifier,
	Node,
	SourceFile,
	VariableDeclaration,
	VariableDeclarationList,
} from '#/ts/adapter.js'
import type { Expr, LowerContext, Section, Stmt } from '#/types.d.ts'

interface MemoryDecl {
	name: string
	min: number
	max?: number
	/** True when declared in a `.d.ts` file; omitted from output if unused by the module. */
	ambient?: boolean
	exported?: string
	from?: { module: string; field: string }
	node?: Node
}

declare module '../types' {
	interface Hooks {
		/** Checks that need the whole file, run once it is lowered */
		finish(c: LowerContext): void
		/** Lower ambient declarations from a `.d.ts` file */
		ambient(c: LowerContext, file: SourceFile): void
		/** `declare const name: T`, which a feature may take for an import */
		declaredConst(
			c: LowerContext,
			list: VariableDeclarationList,
			decl: VariableDeclaration,
			name: Identifier,
			exported: boolean,
			namespace?: string,
		): void
	}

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

	interface CallForm {
		/** A module-level variable initialized with the call */
		global?(
			c: LowerContext,
			list: VariableDeclarationList,
			decl: VariableDeclaration,
			name: Identifier,
			exported: boolean,
		): void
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
		/** Imports other than functions, after those */
		imports?: Section
		memories?: Section
	}
}
