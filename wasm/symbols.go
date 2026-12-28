package main

import (
	"cmp"
	"slices"

	"github.com/redexp/familymarkup-lsp/v2/state"
	fm "github.com/redexp/familymarkup-parser"
)

// Symbol is what `workspace/symbol` of familymarkup-lsp searches in: a family,
// or a member of a family when Family is false. The search itself is in
// src/graph/search.ts, so that it does not wait for the worker.
type Symbol struct {
	Family   bool     `json:"family,omitempty"`
	Uri      string   `json:"uri"`
	Loc      fm.Loc   `json:"loc"`
	Names    []string `json:"names,omitempty"`
	Surnames []string `json:"surnames"`
	// Parents of a child or partners, to tell the namesakes apart
	Child   bool   `json:"child,omitempty"`
	Sources string `json:"sources,omitempty"`
}

func createSymbols(root *state.Root) []Symbol {
	list := make([]Symbol, 0)

	for f := range root.FamilyIter() {
		surnames := slices.Collect(f.NamesIter())

		list = append(list, Symbol{
			Family:   true,
			Uri:      f.Uri,
			Loc:      f.Node.Name.Loc(),
			Surnames: surnames,
		})

		for mem := range f.MembersIter() {
			person := mem.Person

			list = append(list, Symbol{
				Uri:      f.Uri,
				Loc:      person.Name.Loc(),
				Names:    slices.Collect(mem.NamesIter()),
				Surnames: surnames,
				Child:    person.Side == fm.SideTargets,
				Sources:  person.Relation.Sources.Format(),
			})
		}
	}

	// families and members come from maps
	slices.SortFunc(list, func(a, b Symbol) int {
		return cmp.Or(
			cmp.Compare(a.Uri, b.Uri),
			cmp.Compare(a.Loc.Start.Line, b.Loc.Start.Line),
			cmp.Compare(a.Loc.Start.Char, b.Loc.Start.Char),
		)
	})

	return list
}
