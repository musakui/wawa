# Host `Math`

A subset of JS `Math` passed straight in as a WASM import.

- An opt-in declaration file (for example `types/host/math.d.ts`) declares `Math` with WASM-typed signatures (`declare namespace Math { function sin(x: f64): f64 }`). Authors add it to their tsconfig. Without it there is no `Math`.
- `Math.sin(x)` is a call to a bodyless declared function, so it takes the normal import path with the namespace as the import module: `(import "Math" "sin" ...)`. The host passes `{ Math }` in the imports object, which `lib/plugin/wat.js` already accepts.
- Only functions WASM lacks belong here: `sin`, `cos`, `tan`, `exp`, `log`, `pow`, `atan2` and similar, all `f64 -> f64`. Functions WASM has instructions for (`sqrt`, `floor`, `ceil`, `trunc`, `nearest`, `abs`, `min`, `max`, `copysign`) are intrinsics. `Math.PI` is not supported (write `f64.const(...)`), and `Math.imul` and friends map to `i32` intrinsics.

How a bare `"Math"` import resolves under native ESM integration is in [./esm-integration.md](./esm-integration.md).
