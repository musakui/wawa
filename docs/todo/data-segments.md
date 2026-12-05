# Data segments

Initial memory contents. It needs a story for strings and byte arrays, which the language does not have (arrays and strings are rejected). Decide the source syntax (a literal, a byte array, an imported file) and whether strings should match the canonical ABI, see [./wasi.md](./wasi.md).
