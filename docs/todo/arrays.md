# Arrays

## `array.new_elem` and `array.init_elem`

They wait on element segments and tables ([tables.md](tables.md)). (`Arr.fromData` and `array.init_data` are done, with passive segments: see "Data" in [guide.md](../guide.md).)

## Loose ends

- An array from another file is rejected (`unsupported: using arrays from other files`), as a struct is. It goes with the cross-file work ([imports-and-cross-file.md](imports-and-cross-file.md)).
