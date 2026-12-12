# `shared` and 64-bit memories

The limits object (`Memory.create<{ min: 1; max: 16 }>()`) needs a way to say `shared` or 64-bit, and the load and store intrinsics need an `i64` address variant for a 64-bit memory.

## Shared (S, doable)

- Add `shared?: true` to the limits constraint of `Memory<L>` in `types/intrinsics/memory.d.ts`. `memoryLimits` in `lib/features/memory/lower.js` reads it, and `limits` in `memory/print.js` prints `(memory $m 1 4 shared)`.
- The spec requires `max` on a shared memory, so that is one new diagnostic.
- On its own a shared memory is not much use. The atomics (`i32.atomic.load`, `memory.atomic.wait32` and the rest, from the threads proposal) are not in `types/` yet. They are ordinary registry instructions, so adding them is mostly writing signatures, and `lib/intrinsics.test.js` checks each one.
- The fixture needs a host that allows it: `WebAssembly.Memory` must be made with `{ shared: true, maximum }`. Node allows it.

## 64-bit (M to L, needs design)

- The declaration is easy: a flag in the limits that prints `i64` before the numbers.
- The hard part is that addresses of that memory are `i64`. Loads, stores, `memory.size`, `memory.grow`, `memory.fill`, `memory.copy` and `memory.init` are all typed with `i32` today, and which type is right depends on the memory the instruction names (`{ memory: other }`, or the default), which the `.d.ts` cannot say.
- Options: check the address type in the lowering once the memory is known, or add `i64`-address variants of each instruction, which nearly doubles the load and store surface.
- Mixing a 32-bit default memory with a 64-bit second one needs the same check, and `memory.copy` between the two has its own rule.
- Not checked: whether `jco`'s `parse` and the engines we target accept memory64.

Do shared (with atomics) first. 64-bit waits until something needs it.
