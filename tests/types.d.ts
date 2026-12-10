/** A `// test:` directive, which is a call to an export and what it should give */
export interface Call {
	/** The whole directive, which names the test */
	text: string
	fn: string
	/** Source of the arguments */
	args: string
	op: '=>' | '~>' | 'throws'
	/** Source of the expected value, or of what is thrown */
	expected?: string
}

/** The checks written in a fixture, see `directives.js` */
export interface Directives {
	tests: Call[]
	/** Source of each regular expression the printed WAT must match */
	wat: string[]
	/** Source of the host imports */
	imports?: string
	/** Files that this one imports from, which are instantiated and linked */
	links: string[]
	/** The features it uses, when it says */
	needs?: string[]
}
