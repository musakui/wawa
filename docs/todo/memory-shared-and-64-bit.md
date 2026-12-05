# `shared` and 64-bit memories

The limits object (`Memory.create<{ min: 1; max: 16 }>()`) needs a way to say `shared` or 64-bit, and the load and store intrinsics need an `i64` address variant for a 64-bit memory.
