import type { Node } from '#/ts/adapter.js'
import type { Packed, ValType } from '#/types.d.ts'

/** An array type. Every element is mutable, or none is. */
export interface ArrayDecl {
	name: string
	/** What an element is when it is read. A packed one is an `i32`. */
	elem: ValType
	/** Set when the element is stored in fewer bits, and how it is read back */
	packed?: Packed
	mutable: boolean
	node?: Node
}

declare module '#/types.d.ts' {
	interface Module {
		arrays?: ArrayDecl[]
	}
}
