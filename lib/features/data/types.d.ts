import type { Node, CallExpression } from '#/ts/adapter.js'
import type { Expr, LowerContext, Section } from '#/types.d.ts'

/** A data segment */
interface DataSegment {
	/** What instructions call it, with the `$`. Left out for an active segment nothing refers to. */
	name?: string
	/** A passive instruction is kept until an instruction copies it. */
	passive?: boolean
	/** The memory it names, or the first one when left out. Not for a passive segment. */
	memory?: string
	/** Byte offset in the memory. Not for a passive segment. */
	offset?: number
	/** Byte offset in the memory */
	offset: number
	bytes: Uint8Array
	node?: Node
}

declare module '../types' {
	interface ArgResult {
		/** Names such as a data segment's */
		names?: string[]
	}

	interface ArgKinds {
		/** The passive segment a name refers to, and how many bytes it has */
		segment: {
			spec: Record<string, never>
			result: ArgResult & { name: string; length: number }
		}
	}

	interface ArgKind<K extends keyof ArgKinds> {
		/** A check of the call once its values are lowered: the argument as read, and the values */
		check?(
			c: LowerContext,
			call: CallExpression,
			arg: ArgKinds[K]['result'],
			values: Expr[],
		): boolean
	}
}

declare module '#/types.d.ts' {
	interface Module {
		data?: DataSegment[]
	}

	interface Printer {
		/** Data segments, after the functions */
		data?: Section
	}
}
