// link: ./shared.wa.ts
// wat: /\(import "\.\/shared\.wa\.ts" "double"/
import { add_lanes, double } from './shared.wa.ts'

// test: run(21) => 42
export function run(x: i32) {
	return double(x)
}

// imports are hoisted, so this can call `triple` before the import that brings it in
// test: early(5) => 15
export function early(x: i32) {
	return triple(x)
}

import { triple } from './shared.wa.ts'

// lane 3 is 10 + 4
// test: vectors(10) => 14
export function vectors(x: i32) {
	return i32x4.extract_lane(add_lanes(i32x4.splat(x), i32x4.of(1, 2, 3, 4)), 3)
}
