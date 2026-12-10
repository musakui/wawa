/**
 * @import {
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
