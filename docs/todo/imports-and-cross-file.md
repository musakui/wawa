# Imports and cross-file flow

How `*.wa.ts` files use each other. Today calling a function or reading a value declared in another file is reported as unsupported, and only same-file memories and tags work.

Decide:

- How a `declare` maps to a WASM import (module and field). The host rule (namespace = module, function = field) probably generalizes. A top-level `declare` with no namespace imports from `"env"` as a placeholder.
- How a function with a body in another file is pulled in: inlined into one module under a mangled name, or a separate module linked at instantiation. [./esm-integration.md](./esm-integration.md) argues for the second, with the IR storing the module specifier from one mapping function.
- How `.wat` and `.wa.ts` files import each other.

Waits on this:

- sharing a memory across files (`{ memory: other.mem }`)
- tag imports (`declare const X: Tag<...>` as a WASM import)
- tag name mangling, since tag names share an output namespace with other entities
- re-exporting an imported memory, which is rejected for now
- cycle detection between files, which belongs in the IR checks
