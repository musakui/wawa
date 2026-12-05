import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse } from '@bytecodealliance/jco'
import { namespaces } from './intrinsics.js'
import { openProject } from './ts/adapter.js'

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
	const immediates = instruction.params.filter(
		(p) => typeof p === 'object' && p.kind === 'immediate',
	)
	const params = operands.map((type) => `(param ${type})`).join(' ')
	const result = instruction.result === 'void' ? '' : `(result ${instruction.result})`
	const args = operands.map((_, i) => `(local.get ${i})`).join(' ')
	return [
		'(module',
		'(memory 1)',
		`(func ${params} ${result}`,
		`(${ns}.${name} ${immediates.map(() => '0').join(' ')} ${args})`,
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
		for (const ns of namespaces) {
			for (const [name, instruction] of Object.entries(project.instructions[ns])) {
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
		assert.ok(checked > 350, `only ${checked} instructions were checked`)
	})

	test('a shape has the instructions it inherits and not those it lacks', () => {
		const { i8x16, i16x8, i32x4, i64x2, f32x4 } = project.instructions
		assert.ok('add' in i8x16 && 'min_u' in i8x16 && 'add_sat_u' in i8x16)
		assert.ok('min_u' in i16x8 && 'mul' in i16x8)
		assert.ok('min_u' in i32x4 && !('add_sat_u' in i32x4))
		assert.ok('mul' in i64x2 && 'shl' in i64x2 && !('min_u' in i64x2) && !('lt_u' in i64x2))
		assert.ok(!('mul' in i8x16))
		assert.ok('sqrt' in f32x4 && !('shl' in f32x4))
	})
})
