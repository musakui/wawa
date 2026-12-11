declare module '#wa/scene' {
	export type Node = object

	export interface SceneExports extends WebAssembly.Exports {
		mvp_offset(): number
		nrm_offset(): number
		set_perspective(fovy: number, aspect: number, near: number, far: number): void
		set_target(x: number, y: number, z: number): void
		set_eye(x: number, y: number, z: number): void
		update_camera(): void
		update_world_matrices(): void
		compute_world_mvp(n: Node): void
		scene_init(): void
		create_node(parent: Node | null): Node | null
		detach_node(n: Node): number
		set_parent(n: Node, parent: Node | null): number
		destroy_node(n: Node): number
		set_translation(n: Node, x: number, y: number, z: number): number
		set_rotation(n: Node, x: number, y: number, z: number, w: number): number
		set_scale(n: Node, x: number, y: number, z: number): number
		translate_by(n: Node, dx: number, dy: number, dz: number): number
		scale_by(n: Node, sx: number, sy: number, sz: number): number
		set_rotation_euler(n: Node, rx: number, ry: number, rz: number): number
		rotate_euler(n: Node, rx: number, ry: number, rz: number): number
	}

	export default function initScene(
		imports: {
			Math: Math
			env: { memory: WebAssembly.Memory }
		},
		opts?: WebAssembly.WebAssemblyCompileOptions,
	): Promise<{ exports: SceneExports }>
}
