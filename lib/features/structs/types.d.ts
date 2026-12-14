import type { Node } from '#/ts/adapter.js'
import type { ValType } from '#/types.d.ts'
import type { Field } from '#/refs/types.d.ts'

/** A struct type. Fields are listed in declaration order, which is their index. */
export interface StructDecl {
	name: string
	/** The struct it extends, whose fields come first in its own */
	parent?: string
	fields: Field[]
	node?: Node
}

declare module '#/types.d.ts' {
	interface Module {
		structs?: StructDecl[]
	}
}
