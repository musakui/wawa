// Minimal stand-ins for the global types TypeScript requires to exist.
// Projects set `noLib: true` and include this instead of the JS standard library.
interface Array<T> {}
interface Number {}
interface Object {}
interface RegExp {}
interface String {}
interface Boolean {}
interface Function {}
interface IArguments {}
interface NewableFunction {}
interface CallableFunction {}
interface IterableIterator<T, TReturn, TNext> {}
