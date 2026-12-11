import { isNullable, isRef, nonNull } from '#/refs.js'

/**
 * @import {
 *   StorageType,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * A type as WAT spells it
 *
 * @param {StorageType} type
 */
export const wat = (type) => {
	if (!isRef(type)) return type
	const heap = nonNull(type)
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
 */
export const resultClause = (types) => (types.length ? [['result', ...types.map(wat)]] : [])

/**
 * A type that is `(mut ...)` when it can be assigned
 *
 * @param {boolean} mutable
 * @param {StorageType} type
 */
export const mutType = (mutable, type) => (mutable ? ['mut', wat(type)] : wat(type))
