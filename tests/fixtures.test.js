import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { describe, test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'

import { evaluate, parseDirectives } from './directives.js'
import { programs, rejectedPrograms, waitingFor } from './support.js'

const dir = import.meta.dirname

const names = readdirSync(dir).filter((f) => f.endsWith('.wa.ts'))
const valid = names.filter((f) => !f.endsWith('.errors.wa.ts'))
const rejected = names.filter((f) => f.endsWith('.errors.wa.ts'))
const checks = new Map(names.map((f) => [f, parseDirectives(readFileSync(`${dir}/${f}`, 'utf8'))]))
const waiting = waitingFor(dir)

describe('fixtures', () => {
	const { wat, instantiate, assemble } = programs(dir)

	/**
	 * A fresh instance of a file, with the imports it asks for and the files it links to
	 *
	 * @param {string} file
	 * @returns {ReturnType<typeof instantiate>}
	 */
	const load = async (file) => {
		const c = checks.get(file)
		assert.ok(c, `${file} is not in tests/`)
		/** @type {WebAssembly.Imports} */
		const imports = c.imports ? evaluate(c.imports) : {}
		for (const link of c.links) {
			imports[link] = /** @type {WebAssembly.ModuleImports} */ (
				(await load(basename(link))).exports
			)
		}
		return instantiate(file, imports)
	}

	for (const file of names) {
		const c = checks.get(file)
		if (!c) continue
		const missing = waiting.get(file)
		describe(file, { skip: missing ? `waiting for ${missing.join(', ')}` : false }, () => {
			if (valid.includes(file)) {
				test('compiles and validates', () => assemble(file))

				for (const t of c.tests) {
					test(t.text, async () => {
						const run = await load(file)
						/** @type {(number | bigint)[]} */
						const args = evaluate(`[${t.args}]`)
						const call = () => run(t.fn, ...args)
						if (t.op === 'throws') {
							assert.throws(call, t.expected ? evaluate(t.expected) : undefined)
						} else {
							const want = evaluate(/** @type {string} */ (t.expected))
							const got = call()
							if (t.op === '=>') {
								assert.deepEqual(got, want)
							} else {
								assert.ok(Math.abs(Number(got) - Number(want)) < 1e-6, `${got} is not near ${want}`)
							}
						}
					})
				}

				for (const source of c.wat) {
					test(`wat ${source}`, () => assert.match(wat(file), evaluate(source)))
				}
			}
		})
	}

	if (rejected.length) describe('rejected', () => rejectedPrograms(dir))
})
