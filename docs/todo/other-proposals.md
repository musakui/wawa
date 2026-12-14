# Other WebAssembly proposals

None of these is on a roadmap. They are listed so a decision to skip one is on record. Relaxed SIMD is in the WebAssembly 3.0 core spec, and the rest are not.

- **Relaxed SIMD.** In the 3.0 spec, and missing here, although the 128-bit SIMD set is covered. The instructions are `i8x16.relaxed_swizzle`, `i32x4.relaxed_trunc_f32x4_s`/`_u`, `i32x4.relaxed_trunc_f64x2_s`/`_u`, `f32x4.relaxed_madd`, `f32x4.relaxed_nmadd`, `f64x2.relaxed_madd`, `f64x2.relaxed_nmadd`, `i8x16`, `i16x8`, `i32x4` and `i64x2.relaxed_laneselect`, `f32x4` and `f64x2.relaxed_min`/`relaxed_max`, `i16x8.relaxed_q15mulr_s`, `i16x8.relaxed_dot_i8x16_i7x16_s` and `i32x4.relaxed_dot_i8x16_i7x16_add_s`. Their results may differ between engines, so they need a name or a doc comment that says so. They fit the existing lane-shape namespaces in `types/intrinsics/simd-<shape>.d.ts`.
- **Stringref and the JS string builtins.** The instruction index has no string instructions, so they are not in the 3.0 core spec. Strings are rejected today, and are only accepted as the argument of `Data.active` and `Data.passive`. A string type is a prerequisite for the WASI and component-model work.
- **JS promise integration and stack switching.** For async host calls. There is no design for async yet, apart from the note on WASI 0.3 in [wasi.md](wasi.md). Not checked against the proposals' own text.
- **Branch hinting.** Compiler hints for likely and unlikely branches. Not checked.
- **The component model.** A packaging step on top of a core module, as [wasi.md](wasi.md) describes. Not part of the core spec.
- **A `start` function.** The spec runs it automatically at instantiation, after tables and memories are initialized. Nothing marks a function as the start function, so today a module can only run work through an export that the host calls.
- **Custom sections.** The `name` section is only the WAT identifiers, and there is no source map or `producers` section. I did not look at the spec's custom-section chapter.
