import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { parse } from '@bytecodealliance/jco'

import { intrinsicsDir, openProject } from './ts/adapter.js'

/** @param {string} path Relative to the repo root */
const fromRoot = (path) => fileURLToPath(import.meta.resolve(`../${path}`))

/**
 * One function that calls the instruction with operands of the types the registry gives it and
 * returns what it gives back, so a wrong name, operand or result is a validation error.
 *
 * @param {string} ns
 * @param {string} name
 * @param {import('./ts/adapter.js').Instruction} instruction
 */
const wat = (ns, name, instruction) => {
	const operands = instruction.params.filter((p) => typeof p === 'string')
	const segments = instruction.params.filter(
		(p) => typeof p === 'object' && p.kind === 'declared' && p.name === 'PassiveData',
	)
	const immediates = [
		...segments.map(() => '$segment'),
		...instruction.params
			.filter((p) => typeof p === 'object' && p.kind === 'immediate')
			.map(() => '0'),
	]
	const params = operands.map((type) => `(param ${type})`).join(' ')
	const result = instruction.result === 'void' ? '' : `(result ${instruction.result})`
	const args = operands.map((_, i) => `(local.get ${i})`).join(' ')
	return [
		'(module',
		'(memory 1)',
		'(data $segment "")',
		`(func ${params} ${result}`,
		`(${ns}.${name} ${immediates.join(' ')} ${args})`,
		'))',
	].join('\n')
}

describe('the intrinsic registry', () => {
	/** @type {ReturnType<typeof openProject>} */
	let project
	before(() => {
		project = openProject(fromRoot('tests/tsconfig.json'))
	})
	after(() => project.close())

	test('every instruction assembles and validates', async () => {
		/** @type {string[]} */
		const failures = []
		let checked = 0
		for (const [ns, group] of Object.entries(project.instructions)) {
			for (const [name, instruction] of Object.entries(group)) {
				checked++
				try {
					const bytes = new Uint8Array(await parse(wat(ns, name, instruction)))
					if (!WebAssembly.validate(bytes)) failures.push(`${ns}.${name}: invalid`)
				} catch (error) {
					failures.push(`${ns}.${name}: ${error instanceof Error ? error.message : error}`)
				}
			}
		}
		assert.deepEqual(failures, [])
		// a registry that read as empty would pass the loop above
		assert.ok(checked > 10, `only ${checked} instructions were checked`)
	})

	test('every instruction group is aliased to a global', () => {
		const declarations = readdirSync(intrinsicsDir)
			.filter((f) => f.endsWith('.d.ts'))
			.map((f) => readFileSync(`${intrinsicsDir}${f}`, 'utf8'))
		for (const name of Object.keys(project.instructions)) {
			const alias = `\nimport ${name} = Instructions.${name}\n`
			const found = declarations.filter((d) => d.includes(alias)).length
			assert.equal(found, 1, `'${name}' needs exactly one alias, and has ${found}`)
		}
	})
})
