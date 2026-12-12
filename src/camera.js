/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} [opts]
 * @param {(w: number, h: number, c: object) => void} [opts.onResize]
 */
export function setupCamera(canvas, opts) {
	const ctrl = new AbortController()
	const { signal } = ctrl
	const cam = {
		x: 0,
		y: 0,
		z: 0,
		yaw: 0.7,
		pitch: 0.45,
		dist: 4.2,
		fovy: 0.87,
		aspect: 1,
		near: 0.1,
		far: 100,
	}

	/** @type {'orbit' | 'pan' | null} */
	let mode = null
	let lastX = 0
	let lastY = 0

	/** @param {PointerEvent} evt */
	function onUp(evt) {
		mode = null
		canvas.releasePointerCapture(evt.pointerId)
	}

	function resize() {
		const dpr = Math.min(window.devicePixelRatio || 1, 2)
		const w = Math.max(1, Math.floor(canvas.clientWidth * dpr))
		const h = Math.max(1, Math.floor(canvas.clientHeight * dpr))
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w
			canvas.height = h
			cam.aspect = w / h
			opts?.onResize?.(w, h, cam)
		}
	}

	canvas.addEventListener('pointerup', onUp, { signal })
	canvas.addEventListener('pointercancel', onUp, { signal })

	canvas.addEventListener(
		'pointermove',
		(evt) => {
			if (!mode) return
			const dx = evt.clientX - lastX
			const dy = evt.clientY - lastY
			lastX = evt.clientX
			lastY = evt.clientY

			if (mode === 'orbit') {
				cam.yaw += dx * 0.01
				cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.01))
			} else {
				// move the target in the camera's right/up plane, scaled by
				// distance so panning feels consistent at any zoom level
				const k = cam.dist * 0.0015
				const { yaw, pitch } = cam
				const rx = Math.cos(yaw)
				const rz = -Math.sin(yaw)
				const ux = -Math.sin(pitch) * Math.sin(yaw)
				const uy = Math.cos(pitch)
				const uz = -Math.sin(pitch) * Math.cos(yaw)
				cam.x += (-rx * dx + ux * dy) * k
				cam.y += uy * dy * k
				cam.z += (-rz * dx + uz * dy) * k
			}
		},
		{ signal },
	)

	canvas.addEventListener(
		'pointerdown',
		(evt) => {
			mode = evt.button === 2 || evt.shiftKey ? 'pan' : 'orbit'
			lastX = evt.clientX
			lastY = evt.clientY
			canvas.setPointerCapture(evt.pointerId)
		},
		{ signal },
	)

	canvas.addEventListener(
		'wheel',
		(evt) => {
			evt.preventDefault()
			cam.dist = Math.max(1, Math.min(50, cam.dist * (1 + evt.deltaY * 0.001)))
		},
		{ passive: false, signal },
	)

	canvas.addEventListener('contextmenu', (evt) => evt.preventDefault(), { signal })

	const observer = new ResizeObserver(resize)
	observer.observe(canvas)
	resize()

	function stop() {
		observer.disconnect()
		ctrl.abort()
	}

	return { cam, resize, stop }
}
