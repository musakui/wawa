/** @import {ValType} from '#/types.d.ts' */

/**
 * The `(export "name")` of something that is exported, or nothing
 *
 * @param {string} [name]
 */
export const exportClause = (name) => (name ? [['export', JSON.stringify(name)]] : [])

/**
 * The `(result ...)` of something that has results, or nothing
 *
 * @param {readonly ValType[]} types
 */
export const resultClause = (types) => (types.length ? [['result', ...types]] : [])
