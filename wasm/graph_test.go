package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/redexp/familymarkup-lsp/v2/layout"
)

// tree prints persons as `Name(child child)`.
func tree(list []*layout.SvgPerson) string {
	names := make([]string, len(list))

	for i, p := range list {
		names[i] = p.Name

		if len(p.Children) > 0 {
			names[i] += "(" + tree(p.Children) + ")"
		}
	}

	return strings.Join(names, " ")
}

func TestTree(t *testing.T) {
	for name, item := range map[string][2]string{
		"empty":             {"", ""},
		"before surname":    {"?", ""},
		"only surname":      {"Smith", ""},
		"simple":            {"Smith\n\nAnna + Bob =\nCarl", "Anna(Bob(Carl))"},
		"marriage inside":   {"Smith\n\nAnna + Bob =\nCarl\n\nCarl + Anna", "Anna(Bob(Carl(Anna)))"},
		"partner remarries": {"Smith\n\nAnna + Bob\n\nBob + Olga =\nDan", "Anna(Bob) Bob(Olga(Dan))"},
		"single parent":     {"Smith\n\nAnna =\nBob\nCarl\n\nAnna + Dan =\nEva", "Anna(Bob Carl Dan(Eva))"},
	} {
		t.Run(name, func(t *testing.T) {
			var got string

			for _, f := range CreateGraph([]File{{"a", item[0]}}, 0.6).Families {
				got += tree(f.Roots)
			}

			if got != item[1] {
				t.Errorf("got %q, want %q", got, item[1])
			}
		})
	}
}

// Every state of a text which is being typed should make a graph.
func TestTyping(t *testing.T) {
	files, _ := filepath.Glob(os.Getenv("EXAMPLES"))

	if len(files) == 0 {
		t.Skip("no EXAMPLES")
	}

	for _, file := range files {
		data, err := os.ReadFile(file)

		if err != nil {
			t.Fatal(err)
		}

		text := []rune(string(data))

		for i := range text {
			CreateGraph([]File{{file, string(text[:i])}}, 0.6)
			CreateGraph([]File{{file, string(text[:i]) + string(text[i+1:])}}, 0.6)
		}
	}
}

func TestStable(t *testing.T) {
	files := []File{
		{"b", "Jones\n\nAnna + Bob =\nCarl Smith"},
		{"a", "Smith\n\nEva + Carl Jones =\nDan"},
		{"c", "Jones\n\nAnna + Bob =\nCarl Smith"},
	}

	var first string

	for range 20 {
		res, _ := json.Marshal(CreateGraph(files, 0.6))

		if first == "" {
			first = string(res)
		} else if first != string(res) {
			t.Fatal("graph is not stable")
		}
	}
}

func TestSymbols(t *testing.T) {
	graph := CreateGraph([]File{{"a", "Smith (Smyth)\n\nAnna + ? =\nBob (Bobby)"}}, 0.6)

	var got []string

	for _, s := range graph.Symbols {
		got = append(got, strings.Join(s.Names, ",")+"|"+strings.Join(s.Surnames, ",")+"|"+s.Sources)
	}

	want := "|Smith,Smyth| Anna|Smith,Smyth|Anna + ? Bob,Bobby|Smith,Smyth|Anna + ?"

	if res := strings.Join(got, " "); res != want {
		t.Errorf("got %q, want %q", res, want)
	}
}

func TestConnections(t *testing.T) {
	graph := CreateGraph([]File{
		{"a", "Smith\n\nAnna + Bob =\nCarl\n\nCarl + Eva Jones"},
		{"b", "Jones\n\nDan + ? =\nEva"},
	}, 0.6)

	list := graph.Connections.Persons
	name := func(i int) string {
		return fmt.Sprintf("%s%d:%d", list[i].Uri, list[i].Line, list[i].Char)
	}

	var got []string

	for _, group := range graph.Connections.Groups {
		names := make([]string, len(group.Persons))

		for i, id := range group.Persons {
			names[i] = name(id)
		}

		got = append(got, fmt.Sprintf("%d|%s", group.Partners, strings.Join(names, "-")))
	}

	// Eva of the Smiths is linked with Eva of the Joneses
	want := "2|a2:0-a2:7-a3:0 2|a3:0-a5:7 0|a5:7-b3:0 2|b2:0-b2:6-b3:0"

	if res := strings.Join(got, " "); res != want {
		t.Errorf("got %q, want %q", res, want)
	}
}

func TestMentions(t *testing.T) {
	graph := CreateGraph([]File{
		{"a", "Smith\n\nAnna + Bob =\nCarl\n\nCarl + Eva Jones"},
		{"b", "Jones\n\nDan + ? =\nEva"},
	}, 0.6)

	var got []string

	for _, m := range graph.Mentions {
		got = append(got, fmt.Sprintf("%s%d:%d-%d>%s%d:%d", m.Uri, m.Loc.Start.Line, m.Loc.Start.Char, m.Loc.End.Char, m.Target.Uri, m.Target.Line, m.Target.Char))
	}

	want := "a5:0-4>a3:0 a5:11-16>b0:0"

	if res := strings.Join(got, " "); res != want {
		t.Errorf("got %q, want %q", res, want)
	}
}
