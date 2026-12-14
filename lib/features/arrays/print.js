import { mutType } from '#/print/clauses.js'
import { isDefinedHeap } from '#/refs.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	types: (m) => ({
		defs: (m.arrays ?? []).map((a) => [
			'type',
			a.name,
			['array', mutType(a.mutable, a.packed?.storage ?? a.elem, m.heapNames)],
		]),
		linked: !!m.arrays?.some((a) => isDefinedHeap(a.elem)),
	}),
}
