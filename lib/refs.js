/**
 * @import {
 *   Defined,
 *   RefType,
 *   ValType
 * } from './types'
 */

/**
 * The grammar of a reference: a heap type, then `?` when it can be null.
 *
 * - `$t0`: a type the project defines, an opaque identity and not a WAT name
 * - `@any`: a heap type that WebAssembly defines. The two spellings cannot collide.
 */

/**
 * The heap types that WebAssembly defines, by the name it gives them.
 *
 * @type {Record<string, { under?: string; bottomOf?: string; short: string }>}
 */
const BUILTINS = {
	any: { short: 'anyref' },
	eq: { under: 'any', short: 'eqref' },
	struct: { under: 'eq', short: 'structref' },
	array: { under: 'eq', short: 'arrayref' },
	i31: { under: 'eq', short: 'i31ref' },
	func: { short: 'funcref' },
	exn: { short: 'exnref' },
	extern: { short: 'externref' },
	none: { bottomOf: 'any', short: 'nullref' },
	nofunc: { bottomOf: 'func', short: 'nullfuncref' },
	noexn: { bottomOf: 'exn', short: 'nullexnref' },
	noextern: { bottomOf: 'extern', short: 'nullexternref' },
}

/** @param {string} name */
const builtinHeap = (name) => `@${name}`

export const ANY_REF = /** @type {RefType} */ ('@any')
export const EXN_REF = /** @type {RefType} */ ('@exn')
export const I31_REF = /** @type {RefType} */ ('@i31')
export const FUNC_REF = /** @type {RefType} */ ('@func')
export const EXTERN_REF = /** @type {RefType} */ ('@extern')

/**
 * Whether a type is a reference
 *
 * @param {string} [type]
 * @returns {type is RefType}
 */
export const isRef = (type) => type?.[0] === '$' || type?.[0] === '@'

/**
 * Whether a heap type is one that WebAssembly defines
 *
 * @param {string} heap A reference without its `?`
 */
export const isBuiltinHeap = (heap) => heap[0] === '@'

/**
 * The name WebAssembly gives a builtin heap type: `any` for `@any`
 *
 * @param {string} heap
 */
export const builtinName = (heap) => heap.slice(1)

/**
 * How WAT spells a reference to a heap type that WebAssembly defines
 *
 * @param {RefType} id A reference to a builtin heap
 */
export function builtinWat(id) {
	const { short } = BUILTINS[builtinName(nonNull(id))]
	return isNullable(id) ? short : `(ref ${builtinName(id)})`
}

/**
 * The heap type that a source type names, such as `anyref` for `@any`
 *
 * @param {string} name
 */
export function sourceRef(name) {
	const found = Object.entries(BUILTINS).find(([, { short }]) => short === name)
	return found && /** @type {RefType} */ (builtinHeap(found[0]))
}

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

/**
 * Whether a heap type is the same as another or under it, by the WebAssembly hierarchy
 *
 * @param {string} a A heap type, without its `?`
 * @param {string} b
 * @param {Defined} defined
 * @returns {boolean}
 */
export function isHeapSubtype(a, b, defined) {
	for (let at = /** @type {string | undefined} */ (a), seen = 0; at && seen < 1000; seen++) {
		if (at === b) return true
		if (isDefinedHeap(at)) {
			const kind = defined.kind(at)
			// a defined type with no parent is under the builtin heap of its kind
			at = defined.parent?.(at) ?? (kind && builtinHeap(kind))
		} else {
			const { under, bottomOf } = BUILTINS[builtinName(at)] ?? {}
			if (bottomOf) {
				// below every type of its hierarchy, which is any type that reaches the top of it
				const top = builtinHeap(bottomOf)
				return b === top || isHeapSubtype(b, top, defined)
			}
			at = under && builtinHeap(under)
		}
	}
	return false
}

/**
 * Whether a value of type `a` can be used where `b` is wanted.
 *
 * @param {ValType} a
 * @param {ValType} b
 * @param {Defined} defined
 */
export function isAssignable(a, b, defined) {
	if (!isRef(a) || !isRef(b)) return a === b
	if (isNullable(a) && !isNullable(b)) return false
	return isHeapSubtype(heapOf(a), heapOf(b), defined)
}
