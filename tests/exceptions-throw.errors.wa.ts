const Empty = Tag.create<[]>()

export function throwValues(a: i32) {
	return i32.add(a, Tag.throw(Empty)) // error: `Tag.throw` is only valid as a statement
}
