import { wasmName } from './names.js'

/**
 * @import {
 *   RefType,
 *   ValType
 * } from './types'
 */

/**
 * Whether a type is a reference
 *
 * @param {string} [type]
 * @returns {type is RefType}
 */
export const isRef = (type) => type?.[0] === '$'

/**
 * Whether a type is a reference that can be null
 *
 * @param {string} [type]
 */
export const isNullable = (type) => isRef(type) && type.endsWith('?')

/**
 * A reference that cannot be null, for any reference. Other types are returned as they are.
 *
 * @param {ValType} type
 */
export const nonNull = (type) =>
	isNullable(type) ? /** @type {RefType} */ (type.slice(0, -1)) : type

/**
 * The type of a reference to a struct
 *
 * @param {string} name The class name
 * @param {boolean} nullable
 * @returns {RefType}
 */
export const refType = (name, nullable) => {
	const heap = wasmName(name)
	return /** @type {RefType} */ (nullable ? `${heap}?` : heap)
}
