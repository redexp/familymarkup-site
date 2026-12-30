/**
 * The heavy half of the fml editors: CodeMirror plus the WebAssembly parser.
 *
 * Kept out of `FmlEditors.astro` so that the loader there can pull it in with a
 * dynamic import, which puts all of it in a chunk of its own that is only
 * fetched once a code block actually scrolls into view.
 */
import {EditorView, lineNumbers, highlightActiveLine, keymap} from '@codemirror/view';
import {EditorState} from '@codemirror/state';
import {
	HighlightStyle,
	syntaxHighlighting,
	codeFolding,
	foldGutter,
	foldKeymap,
	indentOnInput,
} from '@codemirror/language';
import {defaultKeymap, history, historyKeymap} from '@codemirror/commands';
import {
	familyMarkup,
	familyMarkupBaseTheme,
	foldingChanged,
	initFamilyMarkupWasm,
} from 'familymarkup-codemirror';
import {tags as t} from '@lezer/highlight';
import wasm from 'familymarkup-codemirror/familymarkup.wasm?url';
import goRuntime from 'familymarkup-codemirror/wasm_exec.js?url';

/**
 * `familyMarkupHighlightStyle` with the colors of the site, which depend on the
 * theme. CodeMirror does not have to know when it changes.
 */
const highlightStyle = HighlightStyle.define([
	{tag: t.definition(t.typeName), color: 'var(--fml-family)', fontWeight: 'bold'}, // family name
	{tag: t.variableName, color: 'var(--fml-person)'}, // person name
	{tag: t.propertyName, color: 'var(--fml-alias)'}, // alias
	{tag: t.atom, color: 'var(--fml-unknown)', fontStyle: 'italic'}, // unknown person
	{tag: t.labelName, color: 'var(--fml-label)'}, // relation label
	{tag: t.number, color: 'var(--fml-number)'},
	{tag: t.definitionOperator, color: 'var(--fml-operator)', fontWeight: 'bold'}, // =
	{tag: t.operator, color: 'var(--fml-operator)'}, // -> and +
	{tag: t.separator, color: 'var(--fml-punctuation)'},
	{tag: t.paren, color: 'var(--fml-punctuation)'},
	{tag: t.lineComment, color: 'var(--fml-comment)', fontStyle: 'italic'},
	{tag: t.invalid, color: 'var(--fml-operator)'},
]);

const theme = EditorView.theme({
	'.cm-content': {
		caretColor: 'var(--editor-caret)',
	},
	'.cm-activeLine': {
		backgroundColor: 'var(--editor-active-line)',
	},
	'.cm-gutters': {
		backgroundColor: 'var(--editor-gutter)',
		borderColor: 'var(--editor-border)',
		color: 'var(--editor-gutter-text)',
	},
	'.cm-foldPlaceholder': {
		backgroundColor: 'var(--editor-fold)',
		borderColor: 'var(--editor-border)',
	},
});

let wasmReady;

/** Every editor shares one parser instance; whoever gets here first starts it. */
export function loadParser() {
	return wasmReady ??= initFamilyMarkupWasm({wasm, goRuntime});
}

/** Everything a fml editor needs, `loadParser()` has to be resolved before. */
export function fmlExtensions() {
	return [
		lineNumbers(),
		highlightActiveLine(),
		history(),
		indentOnInput(),
		codeFolding(),
		foldGutter({foldingChanged}),
		keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap]),
		syntaxHighlighting(highlightStyle),
		theme,
		familyMarkupBaseTheme,
		familyMarkup(),
	];
}

/**
 * Replaces a `<pre>` holding a fml snippet with an editor for it.
 *
 * @param {HTMLPreElement} pre
 * @param {HTMLElement} code the `<code class="language-fml">` inside it
 * @returns {Promise<EditorView>}
 */
export default async function mount(pre, code) {
	await loadParser();

	const holder = document.createElement('div');

	holder.className = 'fml-editor';
	pre.replaceWith(holder);

	const view = new EditorView({
		parent: holder,
		state: EditorState.create({
			// Markdown always leaves a trailing newline on fenced blocks, which
			// would show up as a stray empty last line.
			doc: code.textContent.replace(/\n+$/, ''),
			extensions: fmlExtensions(),
		}),
	});

	// A block can still be laid out at zero height if it mounted while its
	// <details> was collapsed, so re-measure when the wrapper opens.
	holder.closest('details')?.addEventListener(
		'toggle',
		() => view.requestMeasure(),
		{once: true},
	);

	return view;
}
