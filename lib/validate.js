/** @import {Diagnostic} from './types' */

/**
 * @param {string} text
 * @param {number} pos
 */
export function getLineAndColumn(text, pos) {
	let line = 1
	let lineStart = 0
	for (let i = text.indexOf('\n'); i !== -1 && i < pos; i = text.indexOf('\n', i + 1)) {
		line++
		lineStart = i + 1
	}
	return { line, column: pos - lineStart + 1 }
}

/**
 * Format as `file:line:column - message`, followed by the offending source.
 *
 * @param {Diagnostic} diagnostic
 * @param {(fileName: string) => string | undefined} readFile
 */
export function formatDiagnostic(diagnostic, readFile) {
	const { fileName, pos, end, text } = diagnostic
	const source = fileName ? readFile(fileName) : undefined
	if (!fileName || source === undefined) return text
	const { line, column } = getLineAndColumn(source, pos)
	return `${fileName}:${line}:${column} - ${text}\n    ${source.slice(pos, end)}`
}
