# Graph page

Everything runs in the browser, there is no server code.

- `wasm/` - build of `/wasm`, the layout from [familymarkup-lsp](https://github.com/redexp/familymarkup-lsp). It is not in git, `pnpm build:wasm` creates it.
- `worker.ts`, `layout.ts` - run the wasm in a worker.
- `webview/` - copy of `client/webview/src` from [vscode-familymarkup](https://github.com/redexp/vscode-familymarkup). Files are kept as close to the original as possible: `--vscode-*` variables, which the styles rely on, are set in `Graph.astro`. Unlike there, `render/families.ts` draws in small parts and can be interrupted, and nothing is measured while drawing (see `lib/translate.ts`).
- `db.ts` - files in IndexedDB.
- `folder.ts` - finds family files in a chosen or dropped folder or zip archive.
- `zip.ts` - reads zip archives, the browser itself does the unpacking.
- `path.ts` - the shortest path between two persons, the same as `svg/path` of the lsp.
- `diagram.ts`, `diagramLayout.ts` - the same path in its own column, where generations are rows. Persons and families are drawn by `webview/`.
- `search.ts` - search field, the same rules as in `workspace/symbol` of the lsp. The list of names comes from the wasm together with the graph.
- `splitter.ts` - changes the width of the editor and the path columns.
- `index.ts` - the page itself.
