//go:build js && wasm

// Command wasm exposes the graph layout of familymarkup-lsp to JavaScript, so
// that the graph page can do without a server. It is the very code that answers
// `svg/families` in the VSCode extension.
//
// It sets a single global function:
//
//	familymarkupGraph(files, fontRatio) -> string
//
// where files is a JSON array of {uri, text}, and the result is a JSON object
// {families, relations, symbols, connections, mentions}. See src/graph/layout.ts for the shape.
//
// Build with `pnpm build:wasm`.
package main

import (
	"encoding/json"
	"syscall/js"
)

func main() {
	js.Global().Set("familymarkupGraph", js.FuncOf(func(_ js.Value, args []js.Value) any {
		var files []File

		if err := json.Unmarshal([]byte(args[0].String()), &files); err != nil {
			panic(err)
		}

		res, err := json.Marshal(CreateGraph(files, args[1].Float()))

		if err != nil {
			panic(err)
		}

		return string(res)
	}))

	<-make(chan struct{})
}
