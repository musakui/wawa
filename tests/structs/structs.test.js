import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { printModule } from '#/print.js'
import { programs, rejectedPrograms } from '../support.js'

describe('structs', () => {
	const { wat, instantiate } = programs(import.meta.dirname)

	test('fields, nesting, mutation and linked lists', async () => {
		const run = await instantiate('structs.wa.ts')
		assert.equal(run('norm2'), 25)
		assert.equal(run('width'), 7)
		assert.equal(run('count', 5), 5)
		assert.equal(run('count', 0), 0)
		// 1 + 2 + 3 + 4, through a list that ends in null
		assert.equal(run('listSum', 4), 10)
		// identity is not equality of fields: the alias is the same struct and the copy is not
		assert.equal(run('identity'), 10)
		assert.equal(run('endOfList'), 1)
		// 5 from the node, and -1 from the null
		assert.equal(run('conditionalNull', 5), 4)
		// the fields came from a type alias
		assert.equal(run('aliased'), 7)
		assert.equal(run('listSum', 0), 0)
		assert.equal(run('isEmpty', 0), 1)
		assert.equal(run('isEmpty', 3), 0)
	})

	test('types come first, in one rec group because they refer to each other', () => {
		const text = wat('structs.wa.ts')
		assert.ok(text.indexOf('(rec') < text.indexOf('(func'))
		assert.match(text, /\(type \$Counter \(struct \(field \$n \(mut i32\)\)\)\)/)
		assert.match(text, /\(field \$next \(mut \(ref null \$Node\)\)\)/)
		assert.match(text, /\(struct\.set \$Counter \$n\s+\(local\.get \$c\)/)
		// a null test is `ref.is_null`, and an inverted one is that and `i32.eqz`
		assert.match(text, /\(ref\.is_null \(local\.get \$list\)\)/)
	})

	test('structs that refer to nothing are plain types', () => {
		const text = printModule({
			structs: [{ name: '$P', fields: [{ name: '$x', type: 'i32', mutable: false }] }],
			sigs: [],
			refFuncs: [],
			imports: [],
			tags: [],
			memories: [],
			globals: [],
			funcs: [],
		})
		assert.equal(text, '(module\n\t(type $P (struct (field $x i32)))\n)\n')
	})

	describe('rejected', () => rejectedPrograms(import.meta.dirname))
})
