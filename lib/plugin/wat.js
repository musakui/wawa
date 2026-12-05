import { parse } from '@bytecodealliance/jco'

/**
 * @import {
 *   Plugin,
 *   ResolvedConfig
 * } from 'vite'
 */

/**
 * @param {string} b64
 * @param {WebAssembly.Imports} [obj]
 * @param {WebAssembly.WebAssemblyCompileOptions} [opts]
 */
const watHelperBase64 = async (b64, obj, opts) => {
	const arr = Uint8Array.fromBase64(b64)
	const mod = await WebAssembly.instantiate(arr, obj, opts)
	return mod.instance
}

/**
 * @param {string} url
 * @param {WebAssembly.Imports} [obj]
 * @param {WebAssembly.WebAssemblyCompileOptions} [opts]
 */
const watHelperUrl = async (url, obj, opts) => {
	const mod = await WebAssembly.instantiateStreaming(fetch(url), obj, opts)
	return mod.instance
}

/**
 * @param {object} [opts]
 * @param {boolean} [opts.buildAsset]
 */
export const wat = (opts) => {
	/** @type {ResolvedConfig} */
	let config

	const b64HelperId = '\0virtual:wat-helper-b64.js'
	const urlHelperId = '\0virtual:wat-helper-url.js'

	const buildAsset = !!opts?.buildAsset

	/** @type {Record<string, string>} */
	const helpers = {
		[urlHelperId]: watHelperUrl.toString(),
		[b64HelperId]: watHelperBase64.toString(),
	}

	const helperRegex = /^\0virtual:wat-helper-(b64|url)\.js$/
	const watFileRegex = /\.wat$/

	return /** @type {Plugin} */ ({
		name: 'wat-loader',
		configResolved(resolvedConfig) {
			config = resolvedConfig
		},
		resolveId: {
			filter: { id: helperRegex },
			handler(id) {
				return id
			},
		},
		load: {
			filter: { id: helperRegex },
			handler(id) {
				if (id in helpers) return `export default ${helpers[id]}`
			},
		},
		transform: {
			filter: { id: watFileRegex },
			async handler(code, id) {
				if (!watFileRegex.test(id)) return null
				try {
					const buf = await parse(code)

					if (buildAsset && config.command === 'build') {
						const referenceId = this.emitFile({
							type: 'asset',
							name: (id.split('/').pop() ?? id).replace(watFileRegex, '.wasm'),
							source: buf,
						})
						const ref = `import.meta.ROLLUP_FILE_URL_${referenceId}`
						return {
							code: `import _i from "${urlHelperId}";export default (o,c)=>_i(${ref},o,c)`,
							map: null,
						}
					}

					const b64 = JSON.stringify(buf.toBase64())
					return {
						code: `import _i from "${b64HelperId}";export default (o,c)=>_i(${b64},o,c)`,
						map: null,
					}
				} catch (error) {
					this.error(/** @type {Error} */ (error))
				}
			},
		},
	})
}

export default wat
