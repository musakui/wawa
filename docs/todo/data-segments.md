# More data segments

Active and passive segments, `memory.init`, `data.drop`, `Arr.fromData` and `array.init_data` are done (see "Data" in [guide.md](../guide.md)). What is left:

- **Bytes from a file.** `import bytes from './x.bin'` needs the plugin and the bundler to agree on what the import is.
- **Other encodings.** Only UTF-8 strings and arrays of byte literals. Typed arrays, or numbers written as `i32` or `f64` in little-endian order, have no syntax yet.
- **Strings as values.** Strings are only accepted as the argument of `Data.active` and `Data.passive`. A string type that matches the canonical ABI is the open question in [wasi.md](wasi.md).
