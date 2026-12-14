/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	data: (m) =>
		(m.data ?? []).map((d) => [
			'data',
			...(d.name ? [d.name] : []),
			...(d.memory ? [['memory', d.memory]] : []),
			...(d.passive ? [] : [['i32.const', String(d.offset)]]),
			// every byte is escaped, so no byte needs special care
			`"${[...d.bytes].map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('')}"`,
		]),
}
