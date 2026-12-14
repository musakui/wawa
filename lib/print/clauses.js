import { builtinWat, isBuiltinHeap, isNullable, isRef, nonNull } from '#/refs.js'

/**
 * @import {
 *   HeapNames,
 *   StorageType,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * A type as WAT spells it
 *
 * @param {StorageType} type
 * @param {HeapNames} [heapNames]
 */
export const wat = (type, heapNames) => {
	if (!isRef(type)) return type
	const id = nonNull(type)
	if (isBuiltinHeap(id)) return builtinWat(type)
	const heap = heapNames?.get(id) ?? id
	return isNullable(type) ? `(ref null ${heap})` : `(ref ${heap})`
}

/**
 * The `(export "name")` of something that is exported, or nothing
 *
 * @param {string} [name]
 */
export const exportClause = (name) => (name ? [['export', JSON.stringify(name)]] : [])

/**
 * The `(type $name)` of a function declared as a type, or nothing
 *
 * @param {string} [name]
 */
export const typeClause = (name) => (name ? [['type', name]] : [])

/**
 * The `(result ...)` of something that has results, or nothing
 *
 * @param {readonly ValType[]} types
 * @param {HeapNames} [heapNames]
 */
export function resultClause(types, heapNames) {
	return types.length ? [['result', ...types.map((t) => wat(t, heapNames))]] : []
}

/**
 * A type that is `(mut ...)` when it can be assigned
 *
 * @param {boolean} mutable
 * @param {StorageType} type
 * @param {HeapNames} [heapNames]
 */
export function mutType(mutable, type, heapNames) {
	const n = wat(type, heapNames)
	return mutable ? ['mut', n] : n
}
