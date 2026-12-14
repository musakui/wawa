import { mutType } from '#/print/clauses.js'
import { isDefinedHeap } from '#/refs.js'

/**
 * @import {Printer} from '#/types.d.ts'
 * @import {StructDecl} from './types'
 */

/**
 * The structs with each one after the one it extends, since a type can only extend one that is
 * already defined. Otherwise they stay in the order they were declared.
 *
 * @param {StructDecl[]} [structs]
 */
function parentsFirst(structs) {
	if (!structs) return []
	const byName = new Map(structs.map((s) => [s.name, s]))
	/** @type {Set<StructDecl>} */
	const done = new Set()
	/** @type {StructDecl[]} */
	const sorted = []
	/** @param {StructDecl} s */
	const add = (s) => {
		if (done.has(s)) return
		done.add(s)
		const parent = s.parent && byName.get(s.parent)
		if (parent) add(parent)
		sorted.push(s)
	}
	structs.forEach(add)
	return sorted
}

/** @type {Printer} */
export const printer = {
	types: (m) => {
		// a type that is extended has to be open, and one that extends is a subtype of its parent
		const extended = new Set(m.structs?.map((s) => s.parent) ?? [])
		return {
			defs: parentsFirst(m.structs).map((s) => {
				const body = [
					'struct',
					...s.fields.map((f) => [
						'field',
						f.name,
						mutType(f.mutable, f.packed?.storage ?? f.type, m.heapNames),
					]),
				]
				const open = extended.has(s.name)
				const sub = s.parent
					? ['sub', ...(open ? [] : ['final']), s.parent, body]
					: open
						? ['sub', body]
						: body
				return ['type', s.name, sub]
			}),
			linked: !!m.structs?.some((s) => s.fields.some((f) => isDefinedHeap(f.type))),
		}
	},
}
