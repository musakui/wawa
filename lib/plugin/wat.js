import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parse } from '@bytecodealliance/jco'
import { compile } from '../compile.js'
import * as ts from '../ts/adapter.js'
import { formatDiagnostic } from '../validate.js'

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
	const resolveRegex = /^(?:\0virtual:wat-helper-(?:b64|url)\.js$|#wa\/)/
	const watFileRegex = /(\.wat|\.wa\.ts)$/

	return /** @type {Plugin} */ ({
		name: 'wat-loader',
		enforce: 'pre',
		configResolved(resolvedConfig) {
			config = resolvedConfig
		},
		resolveId: {
			filter: { id: resolveRegex },
			handler(id) {
				if (id.startsWith('#wa/')) {
					const rel = id.slice(4)
					return resolve(config.root, 'src', rel.endsWith('.wa.ts') ? rel : `${rel}.wa.ts`)
				}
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
					let watSource = code
					if (id.endsWith('.wa.ts')) {
						const localTsconfig = resolve(dirname(id), 'tsconfig.json')
						const tsconfig = existsSync(localTsconfig)
							? localTsconfig
							: resolve(config.root, 'tsconfig.wa.json')
						const project = ts.openProject(tsconfig)
						try {
							const { diagnostics, files } = compile({ ...project, sourceFiles: [id] })
							if (diagnostics.length) {
								const msg = diagnostics
									.map((d) =>
										formatDiagnostic(d, (f) => {
											try {
												return readFileSync(f, 'utf8')
											} catch {
												return undefined
											}
										}),
									)
									.join('\n')
								this.error(msg)
							}
							watSource = files[0]?.wat ?? ''
						} finally {
							project.close()
						}
					}
					const buf = await parse(watSource)
					const deps = [
						...new Set(
							WebAssembly.Module.imports(new WebAssembly.Module(new Uint8Array(buf)))
								.map((i) => i.module)
								.filter((m) => m.endsWith('.wa.ts')),
						),
					]
					for (const dep of deps) {
						this.addWatchFile(resolve(dirname(id), dep))
					}

					/**
					 * @param {string} helper
					 * @param {string} target
					 */
					const wrap = (helper, target) => {
						if (!deps.length) {
							return `import _i from "${helper}";export default (o,c)=>_i(${target},o,c)`
						}
						const imports = deps.map((d, k) => `import _d${k} from ${JSON.stringify(d)};`).join('')
						const link = deps
							.map((d, k) => `_m[${JSON.stringify(d)}]??=(await _d${k}(o,c)).exports;`)
							.join('')
						return `import _i from "${helper}";${imports}export default async(o,c)=>{const _m={...o};${link}return _i(${target},_m,c)}`
					}

					if (buildAsset && config.command === 'build') {
						const referenceId = this.emitFile({
							type: 'asset',
							name: (id.split('/').pop() ?? id).replace(watFileRegex, '.wasm'),
							source: buf,
						})
						const ref = `import.meta.ROLLUP_FILE_URL_${referenceId}`
						return {
							code: wrap(urlHelperId, ref),
							map: null,
						}
					}

					const b64 = JSON.stringify(buf.toBase64())
					return {
						code: wrap(b64HelperId, b64),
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
