# `shared` and 64-bit memories

A memory is declared by `Memory.create<L>()` or imported with `Memory.import<L>(module?, field?)`, with its limits as the type argument `L` (`{ min: 1; max: 16 }`). Both flags are part of a memory's type, so they go in `L`, and a flag on an import is what the host's memory must match, as `min` and `max` are. The engine checks that when it links.

Checked against the toolchain: `jco`'s `parse` and `WebAssembly.validate` accept `(memory 1 2 shared)`, the same as an import, `(memory i64 1)` with an `i64` address, and the atomic instructions. Node 26 can make the host side, `new WebAssembly.Memory({ initial: 1, maximum: 2, shared: true })` and `{ initial: 1n, address: 'i64' }`, which takes `BigInt` sizes. Other engines are not checked.

Shared is small and can be done now. The atomics are most of that work. 64-bit has one real design problem.

## Shared (S to M, doable)

- **The flag.** Add `shared?: true` to the constraint of `Memory<L>` in `types/intrinsics/memory.d.ts`. `memoryLimits` in `lib/features/memory/lower.js` reads it, and `limits` in `memory/print.js` prints `(memory $m 1 4 shared)`, for an import as well.
- **Reading it.** `parseLimits` in `lib/lower/context.js` reads numbers only (`numberProperty` in the adapter), and a table has no `shared`, so read the flag in `memoryLimits` and keep `parseLimits` numeric. The adapter needs a way to read a `true` literal property, which it has not got.
- **Rules.** The spec requires `max` on a shared memory, which is one new diagnostic. `MemoryDecl` gets `shared?: boolean`.
- **Atomics.** On its own a shared memory is not much use. The atomics from the threads proposal are not in `types/` yet:
  - `i32.atomic.load`, `load8_u` and `load16_u`, the `i64` ones with `load32_u`, and the stores of each width.
  - `rmw` for each width: `add`, `sub`, `and`, `or`, `xor`, `xchg` and `cmpxchg`.
  - `memory.atomic.wait32`, `wait64` and `notify`, and `atomic.fence`. A `wait` traps on a memory that is not shared, and the lowering knows which memory it names, so that can be a diagnostic.
  - About 70 in all, mostly signatures. They take the same `{ offset, align, memory }` options, and the alignment of an atomic access has to be its natural one, so `MemArg<4>` with one value says it.
  - Open: the registry reads `<group>.<function>`, and an atomic is `i32.atomic.add` or `i32.atomic.rmw8.add_u`. Check whether a group nested one more level (`i32.atomic`) is read as it stands. If not, the name needs a small mapping, like `literalName` in `lib/intrinsics.js`. `lib/intrinsics.test.js` assembles each one, so a wrong spelling is found.
- **Fixture.** The host makes the memory with `{ shared: true, maximum }`, and an exported shared memory shows up in JS with a `SharedArrayBuffer`. Atomics do not need a second thread to be tested: `rmw` and `cmpxchg` work in one, and `memory.atomic.wait32` with a timeout of 0 gives "not equal" or "timed out" without blocking.

## 64-bit (M to L, one design problem)

Memory64 is in the WebAssembly 3.0 spec.

- **The flag is easy.** `address: 'i64'` in `L`, named as the JS API names it. It prints before the limits, `(memory $m i64 1 4)`, and the same for an import. The bound in `parseLimits` is 2**48 pages instead of 65536, which still fits a `number`. A `Memory<L>` with it is then a different type from a 32-bit one.
- **Addresses.** Every address of a 64-bit memory is an `i64`, and `memory.size`, `memory.grow` and the lengths of `fill` and `copy` are `i64` too. Today each is declared `i32`, and which is right depends on the memory the instruction names, or on the default one, which is the first import and otherwise the first defined, and which the `.d.ts` cannot know.
- **What is new.** A named memory is now a symbol with a type, so `{ memory: m }` could drive the signature: `function load<M extends AnyMemory = Memory32>(addr: Addr<M>, mem?: MemArg<A, M>): i32`, with TypeScript inferring `M` from the options. That is not tried, so check that it infers. Two things stay:
  - The default memory has no option to infer from.
  - The registry reads each instruction's parameter and result types as its signature, and a conditional type like `Addr<M>` is not one it can read. That is the large part: either the registry learns a memory-dependent type, or the lowering fixes the type after it knows the memory.
- **Simplest rule that is sound.** An instruction with no `memory` option uses the default memory, and that has to be 32-bit, so the `.d.ts` can keep `i32` and say that. A 64-bit memory is always named, `{ memory: big }`, and the lowering reports an unnamed use ("name the 64-bit memory with `{ memory }`"). Only the signatures that take a memory option need the generic. A module with only a 64-bit memory has to name it everywhere, which is wordy but not wrong.
- **Other places.**
  - `memory.copy` between a 32-bit and a 64-bit memory: the length has the smaller of the two types.
  - `Data.active`'s offset must be an `i64.const` for a 64-bit memory, and `offsetOf` in `data/lower.js` only reads `i32.const`.
  - An `offset` option above 2**53 cannot be a `number` literal, so cap it, or accept a `bigint` literal.
  - A host `WebAssembly.Memory` of this kind has `BigInt` sizes, so an exported one needs a test of its own.

## Order

Do shared, with the atomics, first. 64-bit waits until something needs more than 4 GiB, and starts with the simplest rule above and a check of how TypeScript infers `M`.
