# Tables

**Table operations.** `table.get`, `table.set`, `table.size`, `table.grow`, `table.fill`, `table.copy`, `table.init`, `elem.drop`, element segments (active, passive and declarative) and `call_indirect`

Not started. A table's element type is `funcref` or `externref`.

## Declaration

A table follows a memory: a module-level `const` that a call initializes, with the limits and the element type as the type argument. `Table.create` defines one and `Table.import` imports one, the way `Memory.create` and `Memory.import` do ([memory/lower.js](../../lib/features/memory/lower.js)), and `Global.import` imports a global ([globals/lower.js](../../lib/features/globals/lower.js)).

```ts
export const funcs = Table.create<{ elem: funcref | null; min: 4; max: 8 }>()
const host = Table.import<{ elem: externref | null; min: 1 }>() // "env" "host"
const other = Table.import<{ elem: funcref | null; min: 1 }>('Host', 'fns') // "Host" "fns"
```

Each is a `calls` entry whose `value` is `misuse`, so a stray call is reported, and the feature owns the variable with a `VariableStatement` entry in `declarations` that calls `ownVariables`, so the variable is the name. An import follows what `Memory.import` does:

- **Module and field.** `importSource` reads the optional `(module, field)` string literals. The module defaults to `"env"` and the field to the name of the variable. It is not written as a bare statement, since a table is always used by name.
- **Limits.** `parseLimits` reads `min` and `max` from the type argument, with `{ most: 2 ** 32 - 1, unit: 'elements', what: 'a table' }`. A missing `min` is TypeScript's to report, and `max < min` is ours. The element type is a new key in the same argument.
- **Imports are the host's to satisfy.** The limits of an import are its declared type: the host's table must have at least `min` elements, and a maximum of at most `max` if one is given. The engine checks that when it links.
- **Always emitted.** An import is a statement in the file, so it is emitted even if nothing uses it, and a host that does not supply it fails to link.
- **`const`, and not exported.** A table must be declared with `const`, and an imported one cannot be exported.
- **Order.** Imports come before defined tables in the index space, so the default table is the first import. `finish` puts them in that order, as `memory` does, and checks that an instruction that needs a table has one.
- **Element type.** A table the host makes holds nullable references (`WebAssembly.Table` with `element: 'externref'` or `'anyfunc'`), so an imported table is `funcref | null` or `externref | null`. A non-null element type needs an initial value, which a host table does not have. A struct or array element type is rejected for now, as it is for a global import, since a JS host cannot make such a value. It should be revisited with [linking.md](linking.md), where the files share one type space.
- **Printing.** The `imports` section prints `(import "m" "f" (table $name <min> <max>? <elem>))`, and `tables` prints a defined one. The `unique` check in `lib/compile.js` needs a `'table'` line for duplicate names, and `Module` gets a `tables` list, as it has `memories` and `globals`.

## Using one

- An instruction names a table with an option, `{ table: t }`, read the way `{ memory: m }` is by `memoryRef`. Like the memory options it needs a new arg kind (`TableRef`, with `table.copy` taking `dest` and `source` as `memory.copy` does) in `types/intrinsics/`. It defaults to the first table.
- A named table has to be declared in the same file. Reading one from another file waits on [imports-and-cross-file.md](imports-and-cross-file.md).

## Still open

- `call_indirect` and `table.get`/`set`.
- How a table relates to function values, which use `call_ref` and need no table. A table is for `call_indirect` and for host interop.
- Element segments need a syntax, much as `Data.active` and `Data.passive` do. They are what `array.new_elem` and `array.init_elem` wait on ([arrays.md](arrays.md)). An active segment checks that it fits the table's `min` elements, as `Data.active` does for a memory.
