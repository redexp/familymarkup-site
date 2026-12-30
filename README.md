# FamilyMarkup

Site with docs for FamilyMarkup

## Development

The visualizer needs a WebAssembly build of `wasm/`, which is not in git. To build it, install:

- [Go](https://go.dev/dl/) 1.26 or newer
- [TinyGo](https://tinygo.org/getting-started/install/) 0.45 or newer, which supports your version of Go
- `wasm-opt` from [binaryen](https://github.com/WebAssembly/binaryen/releases), on `PATH` or in the `WASMOPT` variable

```bash
pnpm install
pnpm build:wasm
pnpm dev
```

Run `pnpm build:wasm` again after changes in `wasm/`.
