# Self-hosting the assembler

The compiler prints folded WAT, and something has to turn that text into a binary. Today that is `parse` from `@bytecodealliance/jco`, a Rust program (`wast` and `wasm-encoder`) compiled to a 2.5 MB WASM component. The goal is a WAT to binary assembler written in `.wa.ts`, compiled by this compiler, so the last piece of the build that is not ours is ours.

## Scope

- **In:** assembling the WAT that `lib/print/index.js` emits, which is a closed, machine-made grammar. The jco `parse` is the oracle that ours is checked against.
- **Out:** the compiler itself. It stands on the TS 7 checker, which cannot be `.wa.ts`. Self-hosting here means the text to binary step, not running the compiler in WASM.
- **Not needed:** hand-written `.wat`, `print` (wasmprinter, binary to text), a validator (`parse` does not validate: it assembles `(module (func (result i32)))`, which `WebAssembly.validate` rejects. The engine is the check, and `tests/support.js` already runs it), and WASI. The Rust binary imports 25 WASI functions only because of std linkage, and none of them is part of what `parse` does.

## The oracle

- `parse(string)` returns the bytes, or throws an error message with a line and column. That is the whole interface (`parse(string) -> result<list<u8>, string>` in the component).
- It is reachable as `parse` from `@bytecodealliance/jco`, which is what `tests/support.js`, `lib/intrinsics.test.js` and `lib/plugin/wat.js` use. The binary is `node_modules/@bytecodealliance/jco-transpile/vendor/wasm-tools.core.wasm`.
- The output has a `name` section. For `tests/add.wat` the sections are type, function, export, code, then `name` with the function names and each function's local names. Compare with the name section stripped at first, and write it once the rest matches (milestone 5).

## What has to be assembled

Collected by compiling the fixtures that existed when this was written (23 files, 46 KB of WAT, no diagnostics, so there are more now):

- **Forms:** `module`, `type`, `rec`, `sub` (with `final`), `struct`, `array`, `field`, `mut`, `func`, `param`, `result`, `local`, `export`, `import`, `memory`, `global`, `ref` (with `null`), `then`, `else`, and the structured instructions `block`, `loop`, `if`, `br`, `br_if`, `return`, `drop`, `call`.
- **Instructions:** 125 distinct ones: the scalar numeric set, `v128` and every lane shape, loads and stores with `offset` and `align`, `memory.*`, `local.*`, `global.*`, `struct.*`, `array.*`, and `ref.*`. `types/intrinsics/*.d.ts` is the full list of what the language can emit, so the registry is the superset.
- **Not in these counts:** data segments (`data`, active and passive), `memory.init`, `data.drop`, `array.new_data` and `array.init_data` (in `tests/data*.wa.ts`), function values (`ref.func`, `call_ref`, `elem declare`, and a `(type $name)` use on a `func` and an `import`), and exceptions (`tag`, `try_table`, `throw` and `throw_ref`, in `tests/exceptions*.wa.ts`). The corpus should include all of them, for milestone 4.
- **Written how:** one line per module, no comments, every name a `$name`, instructions folded. Numbers: `i32.const` and `i64.const` in decimal, floats as JS prints them (`2.5`, `10000000000`, `-3.9`, `-0`). Strings come from `JSON.stringify` and only hold export and import names.

To redo the count, compile every fixture with `compile()` as `programs()` in `tests/support.js` does, and take the token after each `(`. Promote that into a script when the first milestone starts, since the copy that made these numbers is in the ignored `.tmp/`.

## What the language has now

| Needed                                     | State                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Byte buffers, growable (`array.copy`)      | `Arr<u8>`, done                                                                                   |
| Nodes, symbol tables                       | structs with nullable refs, done                                                                  |
| Buffers kept between calls                 | `let buf: Bytes \| null = null`, done                                                             |
| 64-bit integers for LEB128 and `i64.const` | done                                                                                              |
| Strings in errors                          | `Arr.of<Bytes>(...)`, which works and is clumsy                                                   |
| Opcode and keyword tables                  | `Data.passive` with `Arr.fromData`, done                                                          |
| Dispatch on an opcode or a token kind      | `switch` to `br_table` in [control-flow.md](control-flow.md). If-chains work and are not blocking |
| A non-null global buffer                   | `const buf = Arr.create<Bytes>(...)` at module level, done                                        |
| Errors                                     | return a code and put the message in a `Bytes`. Exceptions exist, and are not needed              |

Nothing here is a hard blocker, and nothing needs closures. The one that would improve it most is `switch`.

## Design

**Data model.** Input and output are `Bytes`. A token is a `(start, length, kind)` into the input, never a copy. The tree is `Node { kind: i32, start: i32, len: i32, child: Node | null, next: Node | null }`, a linked list of siblings, and an atom is a leaf. Symbol tables (types, functions, globals, tags, memories, locals, labels) are linked lists of `{ name span, index }`. They are searched linearly, which is fine at this size, and a hash can come later. No allocator is needed, since the host manages the structs.

**Passes.**

1. **Lex and read.** Parentheses, atoms, `$ids`, strings with `\"`, `\\`, `\n`, `\hh` and `\u{...}` escapes, and numbers. The reader builds the tree.
2. **Collect.** Walk the module once, giving each type, function (imports first), global, tag and memory its index, and record names.
3. **Encode.** Write each section into scratch space, then copy it after its LEB128 size. Type definitions are in the order the printer wrote them (it puts a parent before its children), and a `rec` group is one `0x4e` entry. Labels become relative depths, locals become indices (parameters first), and `$names` become indices.
4. **Name section.** Last, once the rest matches.

### Getting bytes across the JS boundary

JS holds an array as an opaque object with no prototype. It can hand one back, but cannot read an element or `.length`. Checked with an export that takes and returns an array. So arrays do not cross the boundary at all. Bytes cross through linear memory:

- **In:** the host has a JS helper that encodes the WAT with `TextEncoder` (`encodeInto` straight into the memory's buffer) and passes `offset` and `length` to the module.
- **Out:** the module writes the binary into memory and returns `offset` and `length` (or exports them), and the host reads `new Uint8Array(memory.buffer, offset, length)`.
- Whether the memory is imported or exported does not matter. Take the buffer from `memory.buffer` after the last call that might `memory.grow`, since growing detaches the old one.

Inside the module the assembler can work on the memory directly (`i32.load8_u` and `i32.store8`), or copy the input into an `Arr<u8>` with a loop of `array.set`. There is no memory-to-array bulk copy: `array.new_data` and `array.init_data` read from data segments, not memory. That is fine, as the copy is one pass.

It works as described, and `tests/boundary.wa.ts` with `boundary.test.js` is the proof: the host `encodeInto`s text into an imported memory, the module copies it into an `Arr<u8>`, changes it and writes it back, and the host decodes the result. A `memory.grow` in the module detaches the host's old `memory.buffer`, so a host reads the buffer again after any call that may grow.

## Decisions and hard parts

- **Floats.** Parsing `2.5` or `1e21` to the correctly rounded `f64`, or `f32`, is the one genuinely hard algorithm in the list. Avoid it: change `number()` in `lib/print/index.js` to print floats as hex floats (`0x1.4p+1`), which the oracle accepts (checked: `0x1.4p+1` assembles to the same bytes as `2.5`) and which the assembler reads exactly with integer shifts. For `f32`, round with `Math.fround` first. `-0` stays as it is.
- **Opcode table.** Do not type the opcodes by hand: the registry alone has 398 instructions. Generate it: the registry test already assembles every registered instruction with jco, so a script can read the opcode (and prefix) from those bytes and write the table out as `.wa.ts`. Structured and GC instructions, which are not in the registry (`block`, `br`, `struct.new`, `ref.cast`), are listed by hand from the spec. The table can be written as a `Data.passive` segment and read with `Arr.fromData`.
- **Strings.** Export and import names are written with `JSON.stringify`, which emits `\uXXXX` for control characters, and WAT spells that `\u{XXXX}`. It cannot happen with a JS identifier or a file path, but check it with a non-ASCII name, and handle `\"`, `\\`, `\n`, `\t`, `\hh` and `\u{...}` in the lexer.
- **Errors.** The oracle gives a line, a column and the text. Ours can be an offset and a short reason. An error here is a compiler bug and not a user's mistake, since the input is our own output.
- **Hand-written `.wat`.** See Scope. The assembler should reject a form it does not know with its name, not misread it.
- **Evaluation order and `Arr.filled`.** The value is first and the length second, as `array.new` takes them.

## Milestones

Each one ends with a check that someone else can run.

0. **Inventory and the corpus.** Promote the count above into a script, keep the WAT of every fixture as the corpus, and add a differential harness: assemble a text with jco and with the self-hosted assembler, compare the bytes with the `name` section stripped, and `WebAssembly.validate` the result. _Exit:_ the harness runs on the corpus with the assembler stubbed to fail, and reports every file.
1. **Reader.** Lexer and tree. _Exit:_ printing the tree gives back each corpus file, byte for byte.
2. **Trivial modules.** Header, type, function, export and code sections, `i32` arithmetic, locals, `call`, `if`, `block`, `loop`, `br`. _Exit:_ `tests/add.wat` and the fixtures that use only these are byte-equal to the oracle.
3. **GC.** `type`, `rec`, `sub`, `struct`, `array`, packed storage, `ref`, `struct.*`, `array.*`, `ref.*`. _Exit:_ the struct, array and packed fixtures are byte-equal.
4. **The rest of the corpus.** Memory, globals, imports, `v128` and the lane shapes, loads and stores with options, and the generated opcode table. _Exit:_ every corpus file, and `lib/intrinsics.test.js` run against the self-hosted assembler.
5. **Name section.** _Exit:_ byte-equal with the name section included.
6. **Bootstrap.** Stage 0 is jco assembling `assembler.wa.ts` (our output). Stage 1 is the assembler assembling that same WAT, and stage 2 assembles it again with stage 1's output. _Exit:_ stage 1 and stage 2 are byte-identical, and equal to stage 0. Then switch `lib/plugin/wat.js` to the self-hosted assembler for `.wa.ts` output.

The `data`, function value and exception forms belong in the corpus for milestone 4.

## Keeping jco

"Drop jco" should mean the plugin no longer needs it at runtime. It is still the oracle for the differential tests (`tests/support.js`, `lib/intrinsics.test.js`), so it stays in `devDependencies`. Removing it entirely loses the one check that tells a wrong assembler from a right one.

## Open questions

- How to hand `.wat` files in the plugin: keep jco as an optional dependency for them, or grow the assembler.
- Whether per-byte calls are acceptable in a Vite build of a large module, which needs a measurement and not a guess.
- Whether `switch` should come before milestone 2 (cleaner dispatch) or after (the assembler runs sooner). The plan above assumes after.

## Where things are

- Oracle callers: `lib/plugin/wat.js`, `tests/support.js`, `lib/intrinsics.test.js`.
- What the printer emits: `lib/print/index.js`, `lib/print/clauses.js` and `lib/features/*/print.js`. `number` in `lib/print/index.js` is where floats are spelt.
- The instruction list: `types/intrinsics/*.d.ts` and `lib/intrinsics.js`.
