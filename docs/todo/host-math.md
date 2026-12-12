# Host `Math`

A subset of JS `Math` passed straight in as a WASM import.

- A declaration file (for example `types/host/math.d.ts`) declares `Math` with WASM-typed signatures (`declare namespace Math { function sin(x: f64): f64 }`). It can be always included, because a module that never calls `Math` must not import it (see "Lazy imports").
- `Math.sin(x)` is a call to a bodyless declared function, which imports with the namespace as the import module: `(import "Math" "sin" ...)`. The host passes `{ Math }` in the imports object, which `lib/plugin/wat.js` already accepts.
- Only functions WASM lacks belong here: `sin`, `cos`, `tan`, `exp`, `log`, `pow`, `atan2` and similar, all `f64 -> f64`. Functions WASM has instructions for (`sqrt`, `floor`, `ceil`, `trunc`, `nearest`, `abs`, `min`, `max`, `copysign`) are intrinsics. `Math.PI` is not supported (write `f64.const(...)`), and `Math.imul` and friends map to `i32` intrinsics.

Not built yet: `types/host/` does not exist. `src/math.wa.ts` works around it by declaring `declare namespace Math { ... }` itself, and `src/gl.js` passes `{ Math, env }` at instantiation.

## Lazy imports

A d.ts is not lowered the way a `.wa.ts` is. `lowerAmbient` in `lib/features/namespaces/lower.js` (the `ambient` hook) only handles ambient memories, and a call to a function declared in another file, a d.ts included, is reported as `calling functions from other files` (`core.js`), and so is using one as a value.

Emitting an import for every declared function would be wrong. An import is a hard requirement at instantiation, so every module would need `{ Math }` from its host even if it never calls `Math`, and `instantiate(name)` with no imports would fail. Instead, add the import the first time a call or value use resolves to a bodyless function from a project d.ts, the way a memory is declared on first use.

To do:

- Emit the import on first use, for calls and for function values.
- Add `types/host/math.d.ts`.
- Test one program that calls `Math.sin` and one that does not, and check the second has no import.

## Precision

The import has the signature that was declared. `declare namespace Math { function sin(x: f32): f32 }` gives `(func (param f32) (result f32))`. JS passes the `f32` as a double, runs `Math.sin` in full double precision, and rounds the result to `f32` on the way back in. That is a correctly rounded `f32` sine with no promote or demote instructions.

So the shared d.ts is `f64 -> f64`, which is what JS `Math` is, and `src/math.wa.ts` can keep its own `f32` declaration. It is graphics code with `f32` matrices, and `f64` would mean wrapping every call in `f32.demote_f64` and `f64.promote_f32`.

Open: a global `Math` from the d.ts and a local `declare namespace Math` in a script-style `.wa.ts` merge into overloads in TypeScript. Check which import the compiler emits for each call. If that is awkward, a file uses either the global or its own declaration, not both.

How a bare `"Math"` import resolves under native ESM integration is in [./esm-integration.md](./esm-integration.md).
