import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { wat } from '#/print/clauses.js'
import {
	asNullable,
	heapOf,
	isAssignable,
	isBuiltinHeap,
	isDefinedHeap,
	isHeapSubtype,
	isRef,
	nonNull,
} from './refs.js'

/** @import {Defined} from './types' */

/**
 * `$t0` is a struct, `$t1` extends it, `$t2` is an array, `$t3` is a function type.
 *
 * @type {Defined}
 */
const defined = {
	kind: (id) =>
		/** @type {Record<string, 'struct' | 'array' | 'func'>} */ ({
			$t0: 'struct',
			$t1: 'struct',
			$t2: 'array',
			$t3: 'func',
		})[id],
	parent: (id) => (id === '$t1' ? '$t0' : undefined),
}

/** @param {string} a @param {string} b */
const under = (a, b) => isHeapSubtype(a, b, defined)

describe('the grammar of a reference', () => {
	test('a defined type and a builtin one cannot be mistaken for each other', () => {
		assert.ok(isRef('$t0') && isRef('$t0?') && isRef('@any') && isRef('@any?'))
		assert.ok(!isRef('i32') && !isRef(undefined))
		assert.ok(isDefinedHeap('$t0?') && !isBuiltinHeap('$t0?'))
		assert.ok(isBuiltinHeap('@extern?') && !isDefinedHeap('@extern?'))
	})

	test('nullability is read and changed apart from the heap', () => {
		assert.equal(heapOf('@extern?'), '@extern')
		assert.equal(nonNull('$t0?'), '$t0')
		assert.equal(asNullable('@any'), '@any?')
		// a number has none
		assert.equal(nonNull('i32'), 'i32')
	})

	test('a builtin prints as WebAssembly spells it', () => {
		assert.equal(wat('@exn?'), 'exnref')
		assert.equal(wat('@any?'), 'anyref')
		assert.equal(wat('@none?'), 'nullref')
		assert.equal(wat('@extern'), '(ref extern)')
		assert.equal(wat('@i31'), '(ref i31)')
		assert.equal(wat('$t0?', new Map([['$t0', '$Node']])), '(ref null $Node)')
	})
})

describe('the heap hierarchy', () => {
	test('struct, array and i31 are under eq, which is under any', () => {
		for (const heap of ['@struct', '@array', '@i31']) {
			assert.ok(under(heap, '@eq') && under(heap, '@any'), heap)
			assert.ok(!under('@eq', heap), heap)
		}
		assert.ok(under('@eq', '@any') && !under('@any', '@eq'))
		assert.ok(!under('@struct', '@array') && !under('@i31', '@struct'))
	})

	test('functions, externals and exceptions are hierarchies of their own', () => {
		for (const heap of ['@func', '@extern', '@exn']) {
			assert.ok(!under(heap, '@any') && !under('@any', heap), heap)
			assert.ok(!under(heap, '@eq'), heap)
		}
		assert.ok(!under('@func', '@extern') && !under('@exn', '@func'))
	})

	test('a defined type is under its kind, its parent, and what they are under', () => {
		assert.ok(under('$t0', '@struct') && under('$t0', '@eq') && under('$t0', '@any'))
		assert.ok(under('$t1', '$t0') && under('$t1', '@struct'))
		assert.ok(!under('$t0', '$t1'))
		assert.ok(under('$t2', '@array') && !under('$t2', '@struct'))
		assert.ok(under('$t3', '@func') && !under('$t3', '@any') && !under('$t3', '@eq'))
	})

	test('a bottom type is under every type of its hierarchy only', () => {
		assert.ok(under('@none', '@any') && under('@none', '@struct') && under('@none', '$t0'))
		assert.ok(under('@none', '@i31') && !under('@none', '@func') && !under('@none', '$t3'))
		assert.ok(under('@nofunc', '@func') && under('@nofunc', '$t3') && !under('@nofunc', '@any'))
		assert.ok(under('@noextern', '@extern') && !under('@noextern', '@exn'))
		assert.ok(under('@noexn', '@exn') && !under('@none', '@noexn') && !under('@noexn', '@none'))
		assert.ok(!under('@any', '@none') && !under('$t0', '@none'))
	})
})

describe('assignability', () => {
	test('a number is only assignable to itself', () => {
		assert.ok(isAssignable('i32', 'i32', defined))
		assert.ok(!isAssignable('i32', 'i64', defined))
		assert.ok(!isAssignable('i32', '@any?', defined) && !isAssignable('@any?', 'i32', defined))
	})

	test('a reference that cannot be null goes where one that can be is wanted, not back', () => {
		assert.ok(isAssignable('$t0', '$t0?', defined))
		assert.ok(isAssignable('$t0', '$t0', defined))
		assert.ok(isAssignable('$t0?', '$t0?', defined))
		assert.ok(!isAssignable('$t0?', '$t0', defined))
		assert.ok(!isAssignable('@any?', '@any', defined))
	})

	test('the heap has to be under the other as well', () => {
		assert.ok(isAssignable('$t1', '$t0?', defined))
		assert.ok(isAssignable('$t1', '@eq', defined))
		assert.ok(!isAssignable('$t0', '$t1?', defined))
		assert.ok(!isAssignable('$t2', '$t0?', defined))
		assert.ok(isAssignable('@none?', '$t0?', defined))
		assert.ok(!isAssignable('@none?', '$t0', defined))
		assert.ok(!isAssignable('@func?', '@any?', defined))
	})
})
