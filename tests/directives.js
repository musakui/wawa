/**
 * The checks a fixture carries, written as line comments on their own line, so a feature's test is
 * one `.wa.ts` file and nothing else. The runner is `fixtures.test.js`.
 *
 * - `// test: f(1, 2) => [2, 1]`: calling the export `f` gives a value that deep-equals the
 *   expression after `=>`. `~>` compares numbers to within 1e-6. `throws` expects a throw, and
 *   `throws WebAssembly.Exception` one of that kind. Every `test` gets a fresh instance.
 * - `// wat: /regex/`: the printed WAT of the file matches.
 * - `// imports: { env: { log: () => {} } }`: the host imports to instantiate the file with.
 * - `// link: ./shared.wa.ts`: the file imports from another file, which is instantiated and passed.
 * - `// needs: closures, structs`: the features the file uses. Leave it out when it uses one at most.
 *   See `features.js`.
 *
 * An expression is JavaScript, trusted like the fixture it is in.
 *
 * `// error: text` in `*.errors.wa.ts` files is read by `support.js`.
 */

/**
 * @import {
 *   Call,
 *   Directives
 * } from './types.d.ts'
 */

const LINE = /^\s*\/\/ (test|wat|imports|link|needs): (.*?)\s*$/
const CALL = /^(\w+)\((.*)\)\s+(=>|~>|throws)(?:\s+(.*))?$/

/**
 * @param {string} source
 * @returns {Directives}
 */
export function parseDirectives(source) {
	/** @type {Directives} */
	const found = { tests: [], wat: [], links: [] }
	for (const line of source.split('\n')) {
		const match = line.match(LINE)
		if (!match) continue
		const [, kind, rest] = match
		if (kind === 'test') {
			const call = rest.match(CALL)
			if (!call) throw new Error(`cannot read '// test: ${rest}'`)
			const [, fn, args, op, expected] = call
			if (op !== 'throws' && !expected) throw new Error(`'// test: ${rest}' needs a value`)
			found.tests.push({ text: rest, fn, args, op: /** @type {Call['op']} */ (op), expected })
		} else if (kind === 'wat') {
			found.wat.push(rest)
		} else if (kind === 'imports') {
			found.imports = rest
		} else if (kind === 'link') {
			found.links.push(rest)
		} else {
			found.needs = rest ? rest.split(/\s*,\s*/) : []
		}
	}
	return found
}

/**
 * Run source from a fixture. Fixtures are in the repo, so this is as trusted as the tests are.
 *
 * @param {string} source An expression
 */
export const evaluate = (source) => new Function(`"use strict"; return (${source})`)()
