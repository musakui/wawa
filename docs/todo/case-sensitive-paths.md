# Path comparison

`samePath` compares lowercased paths, which is fine on macOS. Use `realpath` normalization if this ever runs on a case-sensitive filesystem.
