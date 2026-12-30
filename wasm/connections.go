package main

import (
	"cmp"
	"slices"

	"github.com/redexp/familymarkup-lsp/v2/layout"
	"github.com/redexp/familymarkup-lsp/v2/state"
	fm "github.com/redexp/familymarkup-parser"
)

// Place is where a name is written, which is also an id of a person on the graph.
type Place struct {
	Uri  string `json:"uri"`
	Line int    `json:"line"`
	Char int    `json:"char"`
}

func (p Place) Compare(b Place) int {
	return cmp.Or(
		cmp.Compare(p.Uri, b.Uri),
		cmp.Compare(p.Line, b.Line),
		cmp.Compare(p.Char, b.Char),
	)
}

func placeOf(uri string, token *fm.Token) Place {
	return Place{uri, token.Line, token.Char}
}

// Connections is the graph in which `svg/path` of familymarkup-lsp searches: all
// the persons of a group are connected with each other. The search itself is in
// src/graph/path.ts, so that it does not wait for the worker.
type Connections struct {
	Persons []Place `json:"persons"`
	Groups  []Group `json:"groups"`
}

// Group is partners with their children, or the same person in two families.
type Group struct {
	// Partners go first, then their children
	Persons []int `json:"persons"`
	// Partners is how many of them there are, 0 for the same person
	Partners int `json:"partners"`
}

func createConnections(root *state.Root) Connections {
	res := Connections{
		Persons: make([]Place, 0),
		Groups:  make([]Group, 0),
	}

	families, _ := layout.CreateGraphFamilies(root)

	// they come from a map, and the order decides between the paths of the same length
	slices.SortFunc(families, func(a, b *layout.GraphFamily) int {
		return placeOf(a.Uri, a.Name).Compare(placeOf(b.Uri, b.Name))
	})

	ids := make(map[*layout.GraphPerson]int)

	id := func(p *layout.GraphPerson) int {
		i, ok := ids[p]

		if !ok {
			i = len(res.Persons)
			ids[p] = i
			res.Persons = append(res.Persons, placeOf(p.Family.Uri, p.Token()))
		}

		return i
	}

	for _, f := range families {
		f.Walk(func(p *layout.GraphPerson) {
			if p.Link != nil {
				res.Groups = append(res.Groups, Group{Persons: []int{id(p), id(p.Link)}})
			}

			for _, rel := range p.Relations {
				group := Group{
					Persons:  []int{id(p)},
					Partners: 1 + len(rel.Partners),
				}

				for _, partner := range rel.Partners {
					group.Persons = append(group.Persons, id(partner))
				}

				for _, child := range rel.Children {
					group.Persons = append(group.Persons, id(child))
				}

				res.Groups = append(res.Groups, group)
			}
		})
	}

	return res
}

// Mention is a name or a surname in a text, Target is where it was introduced.
type Mention struct {
	Uri    string `json:"uri"`
	Loc    fm.Loc `json:"loc"`
	Target Place  `json:"target"`
}

func createMentions(root *state.Root) []Mention {
	list := make([]Mention, 0)

	for ref, uri := range root.RefsIter() {
		if ref.Token == nil {
			continue
		}

		var target Place

		switch {
		case ref.Member != nil:
			target = placeOf(ref.Member.Family.Uri, ref.Member.Person.Name)
		case ref.Family != nil:
			target = placeOf(ref.Family.Uri, ref.Family.Node.Name)
		default:
			continue
		}

		if target != placeOf(uri, ref.Token) {
			list = append(list, Mention{uri, ref.Token.Loc(), target})
		}
	}

	slices.SortFunc(list, func(a, b Mention) int {
		return Place{a.Uri, a.Loc.Start.Line, a.Loc.Start.Char}.Compare(Place{b.Uri, b.Loc.Start.Line, b.Loc.Start.Char})
	})

	return list
}
