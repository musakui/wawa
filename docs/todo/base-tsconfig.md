# A base tsconfig to extend

Authors must include `globals.d.ts` and `intrinsics.d.ts` in their tsconfig, which is easy to forget. `tsconfig.wa.json` is the start of a shared base, but its `include` paths are relative to this repo. When a package is shipped, give it a base that finds the declaration files wherever it is installed.
