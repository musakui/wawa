# Todo

Each file is one piece of work. They are in three buckets: what can be built now, what needs a design first, and what waits on something else. A thing is **doable** when its behaviour is settled, or the one open choice is small enough to make while building it. It **needs design** when the syntax or the model is undecided, or it changes something that other features rest on. Effort is a rough size (S is an afternoon, M is a day or two, L is more).

## Plan

- [self-hosting.md](self-hosting.md) (L): replace jco's `parse` with an assembler written in `.wa.ts`. It is checked against jco as the oracle and has milestones, each with an exit check. The first one (the corpus and the differential harness) can start now.
- [linking.md](linking.md): link the `.wa.ts` files of one chunk into one module. A binaryen merge works on the demo, and what is left is wiring it into the plugin.

## Doable

- [control-flow.md](control-flow.md), small
  - `select` (S, the name is the only choice) and `unreachable` (S).
  - `switch` to `br_table` (M, the rules are written down).
  - Tail calls (S to M, no syntax: a `return` of a call lowers to one, except inside a `try`. `return_call_ref` can be done now, and `return_call_indirect` comes after tables).
- [module-level.md](module-level.md)
  - Exporting a mutable global: it compiles, so this is a fixture (S).
  - Arithmetic in global initializers (M).
  - A `start` function (S, how to mark it is a small choice).
- [data-segments.md](data-segments.md): other encodings are the only part with no open question, and it is small.
- [host-math.md](host-math.md) (M): a shared `Math` declaration. It needs imports to be emitted on first use.
- [exported-types.md](exported-types.md) (M): generate the `.d.ts` that `src/wa.d.ts` writes by hand.
- [assignment-destructuring.md](assignment-destructuring.md): `[a, b] = [b, a]`.
- [memory-shared-and-64-bit.md](memory-shared-and-64-bit.md), shared memory and its atomics (S to M, mostly signatures).

## Needs design

- [data-segments.md](data-segments.md), the rest: bytes from a file, and strings as values.
- [module-level.md](module-level.md): export names that differ from the identifier, and custom sections (S to M each, once decided).
- [branch-on-refs.md](branch-on-refs.md): `br_on_*` is an optimisation that changes how existing patterns lower.
- [imports-and-cross-file.md](imports-and-cross-file.md): values, memories, tags and structs from another file, and how the specifier maps to the compiled output. [esm-integration.md](esm-integration.md) is the background.
- Host references: the non-null and nullable forms and moving the checks to `isAssignable`.
- [exnref-rethrow.md](exnref-rethrow.md): holding a caught exception past its handler.
- [memory-shared-and-64-bit.md](memory-shared-and-64-bit.md), 64-bit memories: the address type depends on the memory an instruction names.
- [wasi.md](wasi.md) and [content-mappers.md](content-mappers.md).
- [other-proposals.md](other-proposals.md): proposals that are not on any roadmap, kept so a decision to skip one is on record.

## Waiting on something else

- [tables.md](tables.md): the declaration follows `Memory` (`Table.create` and `Table.import`), and the instructions and element segments are not designed.
- [arrays.md](arrays.md): `array.new_elem` and `array.init_elem` wait on element segments and tables, and the loose ends wait on cross-file imports and host references.

## Cleanup

- [simplify-followups.md](simplify-followups.md) and [review-followups.md](review-followups.md): small refactors and gaps found in review.
