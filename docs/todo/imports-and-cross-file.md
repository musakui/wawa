# Imports and cross-file flow

How `*.wa.ts` files use each other. Done: `import { f } from './b.wa.ts'` of an exported function with a body lowers to a WASM import of `"./b.wa.ts" "f"`, and each file is its own module (see [./esm-integration.md](./esm-integration.md)). Reading a value, memory, tag or struct declared in another file is still reported as unsupported ("using memories from other files", "using tags from other files", and "only exported functions from `.wa.ts` files can be imported"), and only same-file memories and tags work. Extending a struct from another file is rejected too.

Decide:

- How a `declare function` maps to a WASM import (module and field). The host rule (namespace = module, function = field) probably generalizes. A top-level `declare` with no namespace imports from `"env"` as a placeholder. Memories and globals are imported with `Memory.import` and `Global.import` instead (and tables will be, see [tables.md](tables.md)), which name their own module and field.
- Which function maps the specifier written into the wasm to the runtime path of the compiled output. Today the raw `.wa.ts` specifier is used.
- How `.wat` and `.wa.ts` files import each other.

Waits on this:

- sharing a memory across files (`{ memory: other.mem }`)
- tag imports (`Tag.import<...>()`, the same shape as `Memory.import`: a call that initializes a module-level `const`, with the module and field as optional string literals)
- tag name mangling, since tag names share an output namespace with other entities
- re-exporting an imported memory, which is rejected for now
- cycle detection between files, which belongs in the IR checks
