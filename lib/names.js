/**
 * @import {
 *   RefType,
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
export const wasmName = (name) => /** @type {RefType} */ (`$${mangle(name)}`)

/**
 * The name without its `$`, the inverse of `wasmName` for a name that is already mangled
 *
 * @param {string} name A WAT identifier, such as `$Point`
 */
export const bareName = (name) => name.slice(1)

/**
 * Whether a result is a value, rather than nothing
 *
 * @param {ValType | 'void'} [type]
 * @returns {type is ValType}
 */
export const isValue = (type) => !!type && type !== 'void'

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
	return nullable ? `${heap}?` : heap
}

/**
 * The type of every closure's environment: any struct.
 *
 * @type {RefType}
 */
export const ENV = '$.struct?'

/**
 * A type as WAT spells it
 *
 * @param {ValType} type
 */
export const wat = (type) => {
	if (!isRef(type)) return type
	const heap = nonNull(type)
	const name = heap === '$.struct' ? 'struct' : heap
	return isNullable(type) ? `(ref null ${name})` : `(ref ${name})`
}
