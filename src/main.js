import './styles.css'
import * as geom from './geom.js'
import { initGL } from './gl.js'
import { setupCamera } from './camera.js'

const app = initGL(document.querySelector('canvas'))

const tetra = app.createMesh(geom.tetra)
const cube = app.createMesh(geom.cube)
const octa = app.createMesh(geom.octa)

const root = app.sceneInit()
app.renderable(root, tetra)

function planet(p, name, dist, scale) {
	const pivot = app.createNode(p) // spins -> the planet orbits
	const body = app.createNode(pivot)
	app.nodeTranslate(body, dist, 0, 0)
	app.nodeScale(body, scale)
	app.renderable(body, octa)
	return { pivot, body, name }
}

function moon(p, name, dist, scale, tilt = 0) {
	const pivot = app.createNode(p.body) // spins inside the planet's frame
	const body = app.createNode(pivot)
	app.nodeTranslate(body, dist, tilt, 0)
	app.nodeScale(body, scale)
	app.renderable(body, cube)
	return { pivot, name }
}

const planetA = planet(root, 'planetA', 2.5, 0.5)
const moonA1 = moon(planetA, 'moonA1', 1.8, 0.24)
const moonA2 = moon(planetA, 'moonA2', 1.6, 0.2, 0.5)
const planetB = planet(root, 'planetB', 2, 0.35)
const moonB1 = moon(planetB, 'moonB1', 2, 0.26)
app.nodeTranslate(planetB.body, -2, 0.8, 0)

const satC = app.createNode(root)
app.nodeTranslate(satC, 0, -1.8, 0)
app.nodeScale(satC, 0.25)
app.renderable(satC, cube)

const { cam, resize } = setupCamera(app.canvas, {
	onResize: (w, h, c) => {
		app.resize(w, h)
		app.setPerspective(c.fovy, c.aspect, c.near, c.far)
	},
})

app.setPerspective(cam.fovy, cam.aspect, cam.near, cam.far)

let last = 0

function frame(now) {
	resize()
	const cp = Math.cos(cam.pitch)
	app.setCamera(
		cam.x + cam.dist * cp * Math.sin(cam.yaw),
		cam.y + cam.dist * Math.sin(cam.pitch),
		cam.z + cam.dist * cp * Math.cos(cam.yaw),
		cam.x,
		cam.y,
		cam.z,
	)

	const dt = Math.min(now * 0.001 - last, 0.1)
	last = now * 0.001

	// planets orbit the root
	app.nodeRotBy(planetA.pivot, 0, dt * 0.5, 0)
	app.nodeRotBy(planetB.pivot, 0, dt * -0.3, 0)
	// moons orbit their planets
	app.nodeRotBy(moonA1.pivot, 0, dt * 2.2, 0)
	app.nodeRotBy(moonA2.pivot, 0, 0, dt * 1.4)
	app.nodeRotBy(moonB1.pivot, 0, dt * 2.8, 0)

	app.nodeRotBy(satC, -dt * 0.5, dt * 2, 0)

	app.sceneUpdate()
	app.clear()
	app.render()
	requestAnimationFrame(frame)
}

requestAnimationFrame(frame)
