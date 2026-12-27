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
	familyMarkupHighlightStyle,
	foldingChanged,
	initFamilyMarkupWasm,
} from 'familymarkup-codemirror';
import wasm from 'familymarkup-codemirror/familymarkup.wasm?url';
import goRuntime from 'familymarkup-codemirror/wasm_exec.js?url';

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
		syntaxHighlighting(familyMarkupHighlightStyle),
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
