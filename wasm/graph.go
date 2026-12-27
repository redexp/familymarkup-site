package main

import (
	"slices"
	"strings"

	"github.com/redexp/familymarkup-lsp/v2/layout"
	"github.com/redexp/familymarkup-lsp/v2/state"
	fm "github.com/redexp/familymarkup-parser"
)

type File struct {
	Uri  string `json:"uri"`
	Text string `json:"text"`
}

type Graph struct {
	Families  []*layout.SvgFamily   `json:"families"`
	Relations []*layout.SvgRelation `json:"relations"`
	Symbols   []Symbol              `json:"symbols"`

	Connections Connections `json:"connections"`
	Mentions    []Mention   `json:"mentions"`
}

func CreateGraph(files []File, fontRatio float64) Graph {
	root := state.CreateRoot()

	// Root.UpdateDirty walks a map, so with duplicated names the links would
	// differ from one reload to the next. A sorted slice keeps them stable.
	slices.SortFunc(files, func(a, b File) int {
		return strings.Compare(a.Uri, b.Uri)
	})

	for _, file := range files {
		doc := state.CreateDoc(file.Uri, file.Text)

		// Relations written before the first surname make a family without a
		// name, which Root.Update does not expect.
		doc.Root.Families = slices.DeleteFunc(doc.Root.Families, func(f *fm.Family) bool {
			return f.Name == nil
		})

		root.Update(doc)
	}

	root.UpdateUnknownRefs()

	families, relations := layout.Align(root, layout.AlignParams{
		FontRatio: fontRatio,
	})

	return Graph{
		Families:  families,
		Relations: relations,
		Symbols:   createSymbols(root),

		Connections: createConnections(root),
		Mentions:    createMentions(root),
	}
}
