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
export const isRef = (type) => type?.[0] === '$' || type?.[0] === '@'

/**
 * Whether a heap type is one that the project defines
 *
 * @param {string} heap A reference without its `?`
 */
export const isDefinedHeap = (heap) => heap[0] === '$'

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
 * The canonical heap identity of a reference, without nullability.
 *
 * @param {RefType} ref
 */
export const heapOf = (ref) => nonNull(ref)

/**
 * A nullable version of a reference.
 *
 * @param {RefType} ref
 * @returns {RefType}
 */
export const asNullable = (ref) => (isNullable(ref) ? ref : `${ref}?`)

/**
 * The type of a reference to a heap type.
 *
 * @param {RefType} heap Canonical heap identity (without `?`)
 * @param {boolean} nullable
 * @returns {RefType}
 */
export const refType = (heap, nullable) => (nullable ? `${heap}?` : heap)
