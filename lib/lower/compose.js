import { defaultHooks } from './context.js'

/**
 * @import {
 *   Feature,
 *   Hooks
 * } from '../types'
 */

/**
 * Throw if a feature is built on one that is not enabled
 *
 * @param {Feature[]} features
 */
export function checkRequires(features) {
	for (const { name, requires = [] } of features) {
		for (const need of requires) {
			if (features.some((f) => f.name === need)) continue
			throw new Error(`'${name}' needs '${need}'`)
		}
	}
}

/**
 * Group feature handlers by `SyntaxKind` so multiple features can handle the same kind.
 *
 * @template T
 * @param {Feature[]} features
 * @param {keyof Feature} key
 */
export function collectHandlers(features, key) {
	/** @type {Map<number, T[]>} */
	const map = new Map()
	for (const f of features) {
		for (const [kind, fn] of /** @type {[number, T][]} */ (f[key] ?? [])) {
			let list = map.get(kind)
			if (!list) map.set(kind, (list = []))
			list.push(fn)
		}
	}
	return map
}

/**
 * A table of what features add, by key. Unlike handlers, a key can belong to one feature only.
 *
 * @template K
 * @template V
 * @param {Feature[]} features
 * @param {keyof Feature} what
 */
export function collectUnique(features, what) {
	/** @type {Map<K, V>} */
	const map = new Map()
	/** @type {Map<K, string>} */
	const owners = new Map()
	for (const f of features) {
		for (const [key, value] of /** @type {[K, V][]} */ (f[what] ?? [])) {
			const owner = owners.get(key)
			if (owner !== undefined) {
				throw new Error(`${what} '${key}' is added by both '${owner}' and '${f.name}'`)
			}
			owners.set(key, f.name)
			map.set(key, value)
		}
	}
	return map
}

/**
 * How the features read the arguments that are not values. A kind belongs to one feature only.
 *
 * @param {Feature[]} features
 * @returns {NonNullable<Feature['args']>}
 */
export function collectArgs(features) {
	/** @type {Record<string, unknown>} */
	const args = {}
	/** @type {Map<string, string>} */
	const owners = new Map()
	for (const f of features) {
		for (const [kind, impl] of Object.entries(f.args ?? {})) {
			const owner = owners.get(kind)
			if (owner !== undefined) {
				throw new Error(`argument '${kind}' is read by both '${owner}' and '${f.name}'`)
			}
			owners.set(kind, f.name)
			args[kind] = impl
		}
	}
	return args
}

/**
 * Run handlers in order until one handles the node (returns anything other than `false`).
 *
 * @template {unknown[]} A
 * @param {((...args: A) => boolean | void)[] | undefined} handlers
 * @param {A} args
 */
export function dispatch(handlers, ...args) {
	if (!handlers) return false
	for (const fn of handlers) {
		if (fn(...args) !== false) return true
	}
	return false
}

/**
 * How a hook combines when more than one feature defines it. A hook that is not listed is
 * exclusive: a second feature that defines it is an error, not a silent replacement.
 *
 * - `first`: the first feature to return something other than `undefined` wins
 * - `all`: every feature runs, in order, and after the features it `requires`
 *
 * @type {Partial<Record<keyof Hooks, 'first' | 'all'>>}
 */
const MERGE = {
	condition: 'first',
	reference: 'first',
	commonType: 'first',
	field: 'first',
	value: 'first',
	narrow: 'first',
	tupleResults: 'first',
	finish: 'all',
	ambient: 'all',
}

/**
 * Compose feature hooks
 *
 * @param {Feature[]} features
 */
export function mergeHooks(features) {
	for (const f of features) {
		for (const name of Object.keys(f.hooks ?? {})) {
			if (!(name in defaultHooks))
				throw new Error(`feature '${f.name}' has an unknown hook '${name}'`)
		}
	}
	/** @type {Hooks} */
	const hooks = { ...defaultHooks }
	for (const name of /** @type {(keyof Hooks)[]} */ (Object.keys(defaultHooks))) {
		const owners = ownersOf(features, name)
		/** @type {((...args: never[]) => never)[]} */
		const fns = owners.map((f) => /** @type {never} */ (f.hooks?.[name]))
		if (!owners.length) continue
		const mode = MERGE[name]
		if (mode === 'first') {
			Object.assign(hooks, { [name]: firstHook(fns) })
		} else if (mode === 'all') {
			const ordered = afterRequired(owners).map((f) => /** @type {never} */ (f.hooks?.[name]))
			Object.assign(hooks, { [name]: allHooks(ordered) })
		} else if (owners.length > 1) {
			const names = owners.map((f) => `'${f.name}'`).join(' and ')
			throw new Error(`the hook '${name}' can only be defined by one feature, and ${names} both do`)
		} else {
			Object.assign(hooks, { [name]: fns[0] })
		}
	}
	return hooks
}

/**
 * @template {unknown[]} A
 * @template R
 * @param {(((...args: A) => R | undefined) | undefined)[]} fns
 */
function firstHook(fns) {
	/** @param {A} args */
	return (...args) => {
		for (const fn of fns) {
			const res = fn?.(...args)
			if (res === undefined) continue
			return /** @type {R} */ (res)
		}
	}
}

/**
 * @template {unknown[]} A
 * @param {(((...args: A) => void) | undefined)[]} fns
 */
function allHooks(fns) {
	/** @param {A} args */
	return (...args) => {
		for (const fn of fns) fn?.(...args)
	}
}

/**
 * The features in list order, except that one runs after each feature it `requires` that is also in
 * the list. A hook that runs on every feature can rely on what the ones it is built on did.
 *
 * @param {Feature[]} owners
 */
function afterRequired(owners) {
	/** @type {Feature[]} */
	const out = []
	const seen = new Set()
	/** @param {Feature} f */
	const visit = (f) => {
		if (seen.has(f)) return
		seen.add(f)
		for (const need of f.requires ?? []) {
			const dep = owners.find((o) => o.name === need)
			if (dep) visit(dep)
		}
		out.push(f)
	}
	for (const f of owners) visit(f)
	return out
}

/**
 * The features that define a hook of this name
 *
 * @param {Feature[]} features
 * @param {keyof Hooks} name
 */
function ownersOf(features, name) {
	return features.filter((f) => f.hooks?.[name])
}
