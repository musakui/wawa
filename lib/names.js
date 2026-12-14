/**
 * @import {
 *   HeapNames,
 *   ValOrVoid,
 *   ValType
 * } from './types'
 */

const UNSAFE_CHAR = /[^A-Za-z0-9_$.]/g

/** @param {string} ch */
const safeChar = (ch) => `_u${ch.codePointAt(0)?.toString(16)}_`

/**
 * A name that is safe in a WAT identifier
 *
 * @param {string} name
 */
export const mangle = (name) => name.replace(UNSAFE_CHAR, safeChar)

/**
 * The WAT identifier for a declared name, including the `$`.
 *
 * @param {string} name
 */
export const wasmName = (name) => `$${mangle(name)}`

/**
 * The name without its `$`, the inverse of `wasmName` for a name that is already mangled
 *
 * @param {string} name A WAT identifier, such as `$Point`
 */
export const bareName = (name) => name.slice(1)

/**
 * Whether a result is a value, rather than nothing
 *
 * @param {ValOrVoid} [type]
 * @returns {type is ValType}
 */
export const isValue = (type) => !!type && type !== 'void'

/**
 * The WAT names of the defined types in one module.
 *
 * @param {ReadonlyMap<string, string>} preferred The name each defined heap identity would like
 */
export function heapNameTable(preferred) {
	/** @type {Map<string, string>} */
	const names = new Map()
	const taken = new Set()
	return /** @type {HeapNames} */ ({
		get(id) {
			let name = names.get(id)
			if (name === undefined) {
				const base = preferred.get(id)
				if (base === undefined) return
				name = base
				for (let n = 2; taken.has(name); n++) name = `${base}_${n}`
				taken.add(name)
				names.set(id, name)
			}
			return name
		},
	})
}
