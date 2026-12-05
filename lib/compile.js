import { printModule } from './print.js'
import { lower, diagnosticAt, features } from './lower/index.js'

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

/**
 * `check`, with TypeScript's diagnostics too, in the order they appear in each file.
 *
 * @param {Project} project
 */
export function analyze(project) {
	const { modules, diagnostics: ours } = check(project)
	const files = new Set(project.sourceFiles.map((f) => f.toLowerCase()))
	const oursByFile = Map.groupBy(ours, (o) => o.fileName)
	const theirs = project.getDiagnostics().filter((t) => {
		return (
			(!t.fileName || files.has(t.fileName.toLowerCase())) &&
			!oursByFile.get(t.fileName)?.some((o) => o.pos < t.end && t.pos < o.end)
		)
	})
	const diagnostics = [...theirs, ...ours].toSorted(
		(a, b) => (a.fileName ?? '').localeCompare(b.fileName ?? '') || a.pos - b.pos,
	)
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
		: modules.map(({ fileName, module: m }) => ({ fileName, wat: printModule(m) }))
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
		const seen = new Set()
		for (const { name, node } of items) {
			if (!name) continue
			if (seen.has(name) && node) {
				diagnostics.push(diagnosticAt(node, `duplicate ${what} '${name}'`))
			}
			seen.add(name)
		}
	}

	unique('tag', mod.tags)
	unique('global', mod.globals)
	unique('struct', mod.structs)
	unique('memory', mod.memories)
	unique('function', [...mod.imports, ...mod.funcs])
	unique(
		'export',
		[...mod.funcs, ...mod.globals, ...mod.tags, ...mod.memories].map((x) => ({
			name: x.exported,
			node: x.node,
		})),
	)
	return diagnostics
}
