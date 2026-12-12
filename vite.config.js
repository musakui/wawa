import { defineConfig } from 'vite'
import { wat } from './lib/plugin/wat.js'

export default defineConfig({
	plugins: [wat({ buildAsset: true })],
})
