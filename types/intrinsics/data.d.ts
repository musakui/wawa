/**
 * An active segment, which is copied into a memory when the module is instantiated. It is gone
 * after that, so no instruction takes one. It is a name for where its bytes are.
 */
declare class ActiveData {
	private readonly __active: never
}

/** A passive segment: bytes the module keeps until an instruction copies them into a memory */
declare class PassiveData {
	private readonly __passive: never
}

/** Bytes in the module that are not code */
declare namespace Data {
	/**
	 * Copy bytes into a memory at `offset` when the module is instantiated. At module level, as a
	 * statement or the initializer of a `const`. `offset` is an `i32.const`, and the bytes are a
	 * string (UTF-8) or an array of byte literals, each 0 to 255. The memory is the first one unless
	 * `mem` names another.
	 */
	function active(offset: i32, bytes: string | number[], mem?: MemRef): ActiveData

	/**
	 * Keep bytes in the module, to be copied out later. Only valid as the initializer of a
	 * module-level `const`, which is the name of the segment. The bytes are a string (UTF-8) or an
	 * array of byte literals, each 0 to 255.
	 */
	function passive(bytes: string | number[]): PassiveData

	/** The number of bytes of a segment, a constant */
	function length(segment: ActiveData | PassiveData): i32

	/** Where the bytes of an active segment start in the memory, a constant */
	function offset(segment: ActiveData): i32
}

declare namespace Instructions {
	/** Instructions on a passive segment. */
	namespace data {
		/** Free the bytes of the segment. Later copies of it can only be empty. */
		function drop(segment: PassiveData): void
	}
}

import data = Instructions.data
