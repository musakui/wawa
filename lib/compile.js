import { lower, diagnosticAt } from './lower/index.js'
import { features } from './features/index.js'
import { printModule } from './print/index.js'
import { pathKey } from './ts/adapter.js'

/** @import {Node} from './ts/adapter' */
/**
 * @import {
 *   Diagnostic,
 *   Module,
 *   Project
 * } from './types'
 */

/**
 * Lower and check a project without printing anything.
 *
 * @param {Project} project
 */
export function check(project) {
	const { modules, diagnostics } = lower(project, features)
	for (const { module } of modules) diagnostics.push(...checkModule(module))
	return { modules, diagnostics }
}

const byName = new Intl.Collator()

/**
 * `check`, with TypeScript's diagnostics too, in the order they appear in each file.
 *
 * @param {Project} project
 */
export function analyze(project) {
	const { modules, diagnostics: ours } = check(project)
	const files = new Set(project.sourceFiles.map(pathKey))
	const oursByFile = Map.groupBy(ours, (o) => o.fileName)
	const theirs = project.getDiagnostics().filter((t) => {
		return (
			(!t.fileName || files.has(pathKey(t.fileName))) &&
			!oursByFile.get(t.fileName)?.some((o) => o.pos < t.end && t.pos < o.end)
		)
	})
	const diagnostics = [...theirs, ...ours].toSorted((a, b) => {
		return byName.compare(a.fileName ?? '', b.fileName ?? '') || a.pos - b.pos
	})
	return { modules, diagnostics }
}

/**
 * Compile a project's `.wa.ts` sources to WAT, one module per file
 *
 * @param {Project} project
 */
export function compile(project) {
	const { modules, diagnostics } = analyze(project)
	const files = diagnostics.length
		? []
		: modules.map(({ fileName, module: m }) => ({ fileName, wat: printModule(m, features) }))
	return { diagnostics, files }
}

/**
 * Whole-module checks that are easier on IR than on the AST.
 *
 * @param {Module} mod
 */
export function checkModule(mod) {
	/** @type {Diagnostic[]} */
	const diagnostics = []

	/**
	 * @param {string} what
	 * @param {{ name?: string; node?: Node }[]} items
	 */
	const unique = (what, items) => {
		/** @type {Map<string, Node | undefined>} */
		const seen = new Map()
		for (const { name, node } of items) {
			if (!name) continue
			if (seen.has(name)) {
				// a synthesized item (a thunk, a lambda) has no node, so blame the one that has
				const loc = node ?? seen.get(name)
				if (loc) diagnostics.push(diagnosticAt(loc, `duplicate ${what} '${name}'`))
			}
			seen.set(name, seen.get(name) ?? node)
		}
	}

	unique('tag', mod.tags ?? [])
	unique('struct', mod.structs ?? [])
	unique('global', mod.globals ?? [])
	unique('memory', mod.memories ?? [])
	unique('function', [...(mod.imports ?? []), ...mod.funcs])

	return diagnostics
}
