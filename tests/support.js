import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { parse } from '@bytecodealliance/jco'

import { features } from '#/features/index.js'
import * as ts from '#/ts/adapter.js'
import { analyze, check } from '#/compile.js'
import { printModule } from '#/print/index.js'
import { getLineAndColumn } from '#/validate.js'

import { parseDirectives } from './directives.js'

/** @param {string} path Relative to the repo root */
export const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))

/**
 * The files in a folder that say they need a feature that has not been delivered (is not in
 * `features`), and which ones. They wait for it, so that a fixture can be committed before or after
 * its feature, and they are left out of what the others compile with.
 *
 * @param {string} dir
 * @returns {Map<string, string[]>}
 */
export function waitingFor(dir) {
	const delivered = new Set(features.map((f) => f.name))
	/** @type {Map<string, string[]>} */
	const waiting = new Map()
	for (const name of readdirSync(dir).filter((f) => f.endsWith('.wa.ts'))) {
		const needs = parseDirectives(readFileSync(`${dir}/${name}`, 'utf8')).needs ?? []
		const missing = needs.filter((n) => !delivered.has(n))
		if (missing.length) waiting.set(name, missing)
	}
	return waiting
}

/**
 * The valid programs in the tests folder, compiled. Call it inside a `describe`.
 *
 * @param {string} dir The folder of the test, `import.meta.dirname`
 */
export function programs(dir) {
	const skip = [...waitingFor(dir).keys()]
	const folder = `/${basename(dir)}/`
	/** @type {ReturnType<typeof ts.openProject>} */
	let project
	before(() => {
		project = ts.openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	/** @type {ReturnType<typeof analyze> | undefined} */
	let analyzed

	/** @type {Map<string, string>} */
	const printed = new Map()

	/**
	 * The WAT of one file. The folder is lowered together, since a file can use another, but only a
	 * diagnostic in this file fails it, so a file that does not compile does not fail the others.
	 *
	 * @param {string} name A file in the folder, such as `add.wa.ts`
	 */
	const wat = (name) => {
		const found = printed.get(name)
		if (found !== undefined) return found

		// only this folder's files are lowered; the checker still sees them all
		analyzed ??= analyze({
			...project,
			sourceFiles: project.sourceFiles.filter(
				(f) =>
					f.includes(folder) && !f.includes('.errors.') && !skip.some((s) => f.endsWith(`/${s}`)),
			),
		})
		const file = analyzed.modules.find((m) => m.fileName.endsWith(`${folder}${name}`))
		assert.ok(file, `no output for ${name}`)
		assert.deepEqual(
			analyzed.diagnostics.filter((d) => !d.fileName || ts.samePath(d.fileName, file.fileName)),
			[],
		)
		const text = printModule(file.module, features)
		printed.set(name, text)
		return text
	}

	/** @type {Map<string, Promise<WebAssembly.Module>>} */
	const modules = new Map()

	/**
	 * The backstop: whatever we print must assemble and validate. It is done once per file, and every
	 * instance after that is made from the same module.
	 *
	 * @param {string} name A file in the folder
	 */
	const assemble = (name) => {
		let module = modules.get(name)
		if (!module) {
			module = (async () => {
				const bytes = new Uint8Array(await parse(wat(name)))
				assert.ok(WebAssembly.validate(bytes), `${name}: invalid module`)
				return WebAssembly.compile(bytes)
			})()
			modules.set(name, module)
		}
		return module
	}

	/**
	 * @param {string} name A file in the folder
	 * @param {WebAssembly.Imports} [imports]
	 */
	const instantiate = async (name, imports = {}) => {
		const instance = await WebAssembly.instantiate(await assemble(name), imports)
		/**
		 * @param {string} fn An exported function
		 * @param {...(number | bigint)} args
		 */
		const run = (fn, ...args) => {
			const f = instance.exports[fn]
			if (typeof f !== 'function') throw new Error(`${name} does not export ${fn}`)
			return f(...args)
		}
		return Object.assign(run, { exports: instance.exports })
	}

	return { wat, instantiate, assemble, project: () => project }
}

/**
 * Which diagnostics a program is expected to have, written in the program itself: `// error: text`
 * means a diagnostic whose message contains `text` starts in the statement the comment ends, and
 * `// error: a | b` means several. A statement without a marker must have none.
 *
 * The marker belongs to the statement it follows, not to its line, so it keeps working when a
 * formatter wraps the statement and moves the comment to the last line. Statements are told apart
 * by the line they start on, so one that holds another on the same line counts as one.
 *
 * @param {string} source
 * @param {ts.Node} file The parsed source
 */
function expectations(source, file) {
	/** @type {Map<number, string[]>} */
	const expected = new Map()
	const lines = source.split('\n')
	const starts = lines.map((_, i) => lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0))
	for (const [i, line] of lines.entries()) {
		const match = line.match(/\/\/ error: (.*)$/)
		if (match) {
			const code = line.slice(0, match.index).trimEnd()
			let pos
			if (code) {
				// trailing: the last character of code in the line, which is inside the statement it ends
				pos = starts[i] + code.length - 1
			} else if (i > 0 && lines[i - 1].trimEnd().endsWith('{')) {
				// first line of a block: the formatter moves a trailing comment after `{` here,
				// so it belongs to the statement that opens the block
				pos = starts[i - 1] + lines[i - 1].trimEnd().length - 1
			} else {
				// own line: applies to the statement that starts on the next line of code
				let next = i + 1
				while (next < lines.length && (!lines[next].trim() || lines[next].trim().startsWith('//')))
					next++
				pos = starts[next] + lines[next].search(/\S/)
			}
			const at = statementLine(source, file, pos)
			expected.set(at, [...(expected.get(at) ?? []), ...match[1].split(' | ')])
		}
	}
	return expected
}

/**
 * The line the innermost statement around an offset starts on. A statement is what sits directly in
 * a file or a block.
 *
 * @param {string} source
 * @param {ts.Node} file
 * @param {number} pos
 */
function statementLine(source, file, pos) {
	let start = pos
	/** @param {ts.Node} node */
	const visit = (node) => {
		if (pos < node.pos || pos >= node.end) return
		const parent = node.parent
		if (parent && (ts.isSourceFile(parent) || ts.isBlock(parent) || ts.isModuleBlock(parent))) {
			start = node.getStart()
		}
		node.forEachChild(visit)
	}
	visit(file)
	return getLineAndColumn(source, start).line
}

/**
 * Check every `*.errors.wa.ts` in the tests folder against the diagnostics its markers expect. Call
 * it inside a `describe`.
 *
 * @param {string} dir The folder of the test, `import.meta.dirname`
 */
export function rejectedPrograms(dir) {
	const skip = [...waitingFor(dir).keys()]
	/** @type {ReturnType<typeof ts.openProject>} */
	let project
	before(() => {
		project = ts.openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	for (const name of readdirSync(dir).filter(
		(f) => f.endsWith('.errors.wa.ts') && !skip.includes(f),
	)) {
		test(name, () => {
			const path = `${dir}/${name}`
			const source = readFileSync(path, 'utf8')
			const sourceFile = project.program.getSourceFile(path)
			assert.ok(sourceFile, `${name} is not in tests/tsconfig.json`)
			const expected = expectations(source, sourceFile)

			/** @type {Map<number, string[]>} */
			const actual = new Map()
			for (const d of check(project).diagnostics) {
				if (!d.fileName || !ts.samePath(d.fileName, path)) continue
				const at = statementLine(source, sourceFile, d.pos)
				actual.set(at, [...(actual.get(at) ?? []), d.text])
			}

			for (const [line, texts] of expected) {
				const got = actual.get(line) ?? []
				assert.equal(
					got.length,
					texts.length,
					`line ${line}: expected ${texts.length} diagnostic(s), got ${JSON.stringify(got)}`,
				)
				for (const text of texts) {
					assert.ok(
						got.some((g) => g.includes(text)),
						`line ${line}: expected "${text}" in ${JSON.stringify(got)}`,
					)
				}
			}
			for (const [line, got] of actual) {
				assert.ok(expected.has(line), `line ${line}: unexpected ${JSON.stringify(got)}`)
			}
		})
	}
}
