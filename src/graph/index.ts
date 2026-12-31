import {EditorView} from '@codemirror/view';
import {EditorState, type Text} from '@codemirror/state';
import {loadParser, fmlExtensions} from '../lib/fml-editor.js';
import * as db from './db';
import type {StoredFile} from './db';
import layout, {type Graph, type Place} from './layout';
import {canOpenFolder, openFolder, openZips, fromDrop, isZip, type TextFile} from './folder';
import {createSearch, fullName} from './search';
import {findPath, samePlace} from './path';
import {createDiagram} from './diagram';
import {createSplitter} from './splitter';
import {resize} from './webview/app';
import {getFontRatio} from './webview/theme';
import {fit, fitPersons, showItem, showClose, ensureVisible} from './webview/lib/viewport';
import {onOpen} from './webview/lib/events';
import renderFamilies from './webview/render/families';
import highlight from './webview/controllers/highlight';
import drawPath, {clearPaths} from './webview/controllers/path';
import type {Docs} from './webview/render/Docs';
import type {RenderFamily} from './webview/render/RenderFamily';
import type {RenderPerson} from './webview/render/RenderPerson';
import type {Loc} from './webview/types';

const $ = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as T;

const page = $('graph');
const input = $<HTMLInputElement>('graph-input');
const folderButton = $('graph-folder');
const clearButton = $<HTMLButtonElement>('graph-clear');
const routeButton = $('graph-route');
const targetButton = $<HTMLButtonElement>('graph-target');
const toggleButton = $('graph-toggle');
const diagramButton = $<HTMLButtonElement>('graph-diagram-toggle');
const fullscreenButton = $('graph-fullscreen');
const messageBox = $('graph-message');
const diagram = createDiagram($('graph-diagram-view'), () => bottomOf('graph-diagram-tools'));
const i18n = JSON.parse(page.dataset.i18n);

const SELECTED_KEY = 'familymarkup-graph-file';
const EDITOR_KEY = 'familymarkup-graph-editor';
const DIAGRAM_KEY = 'familymarkup-graph-diagram';
const EDITOR_WIDTH_KEY = 'familymarkup-graph-editor-width';
const DIAGRAM_WIDTH_KEY = 'familymarkup-graph-diagram-width';
const RENDER_DELAY = 300;

let files: StoredFile[] = [];
/** Not in `files` until something is typed, when there is nothing to show */
let current: StoredFile | null = null;
let docs: Docs | null = null;
let graph: Graph | null = null;

// ---------- columns, before the parser is loaded, otherwise they would jump

for (const [id, property, key, direction] of [
	['graph-editor-splitter', '--editor-width', EDITOR_WIDTH_KEY, 1],
	['graph-diagram-splitter', '--diagram-width', DIAGRAM_WIDTH_KEY, -1],
] as const) {
	createSplitter({
		splitter: $(id),
		view: $('graph-pane'),
		direction,
		width: recall(key),
		setWidth: width => page.style.setProperty(property, width === null ? null : width + 'px'),
		onChange: width => remember(key, width === null ? '' : String(width)),
	});
}

// ---------- editor

const states = new WeakMap<StoredFile, EditorState>();

await loadParser();

const editor = new EditorView({parent: $('graph-editor')});

function createState(text: string) {
	return EditorState.create({
		doc: text,
		extensions: [
			fmlExtensions(),
			EditorView.lineWrapping,
			EditorView.updateListener.of(({docChanged, selectionSet, state, transactions}) => {
				if (docChanged) {
					current.text = state.doc.toString();
					save(current);
					renderLater();
				}
				else if (selectionSet) {
					// not when the cursor was moved by the page
					const byUser = transactions.some(tr => tr.isUserEvent('select'));

					// positions in the old graph do not match the text
					if (stale) {
						selectedWhileStale = byUser;
						return;
					}

					const item = highlightCursor();

					if (item && byUser) {
						fillSearch(item);
					}
				}
			}),
		],
	});
}

/** Without a file there is an empty text, which becomes a file on the first change */
function select(file: StoredFile = {id: 0, name: i18n.untitled + '.family', text: ''}) {
	if (current) {
		states.set(current, editor.state);
	}

	current = file;

	if (!states.has(file)) {
		states.set(file, createState(file.text));
	}

	editor.setState(states.get(file));
	remember(SELECTED_KEY, String(file.id));
	update();
}

/** What depends on the list of files */
function update() {
	clearButton.disabled = files.length === 0;
	$('graph-empty').hidden = files.some(file => file.text.trim() !== '');
}

function scrollToCursor() {
	const {scrollDOM, state} = editor;

	// not EditorView.scrollIntoView, it would scroll the page too
	scrollDOM.scrollTop = editor.lineBlockAt(state.selection.main.head).top - scrollDOM.clientHeight / 2;
}

/** Lines and chars of the parser are zero based and count code points */
function toLoc(doc: Text, offset: number): Loc['start'] {
	const line = doc.lineAt(offset);

	return {
		line: line.number - 1,
		char: [...line.text.slice(0, offset - line.from)].length,
	};
}

function toOffset(doc: Text, {line, char}: Loc['start']) {
	const {from, text} = doc.line(Math.min(line + 1, doc.lines));

	return from + [...text].slice(0, char).join('').length;
}

/** Only the first mention of a person is on the graph, so the others lead to it */
function findIntroduction(uri: string, {line, char}: Loc['start']): Place {
	const place = {uri, line, char};

	if (docs.get(uri)?.byPos(place)) return place;

	const mention = graph.mentions.find(({uri: u, loc: {start, end}}) => (
		u === uri && start.line === line && start.char <= char && char <= end.char
	));

	return mention ? mention.target : place;
}

function highlightCursor() {
	diagram.highlight(null);

	if (!docs || !current || stale) return;

	const {doc, selection: {main}} = editor.state;
	const {uri, ...pos} = findIntroduction(toUri(current), toLoc(doc, main.from));
	const item = highlight(docs, uri, pos);

	targetButton.disabled = !item;

	if (item) {
		diagram.highlight({uri, ...item.loc.start});
	}

	// same as in the extension: a selected name is shown on the graph
	if (item && !main.empty && editor.hasFocus) {
		showItem(item);
	}

	return item;
}

// ---------- files

/** Files are laid out in the order of uri, id makes it unique */
function toUri(file: StoredFile) {
	return file.name + '/' + file.id;
}

function byUri(uri: string) {
	return files.find(file => toUri(file) === uri);
}

function save(file: StoredFile) {
	if (!files.includes(file)) {
		create(file);
	}
	else if (file.id) {
		db.saveFile(file).catch(notSaved);
	}
}

/** Until it has an id the file is only in memory */
async function create(file: StoredFile) {
	files.push(file);

	const {name, text} = file;

	file.id = await addToDb({name, text});

	// everything was cleared or replaced in the meantime
	if (!files.includes(file)) {
		db.deleteFile(file.id).catch(notSaved);
		return;
	}

	if (file.text !== text) {
		save(file);
	}

	if (file === current) {
		remember(SELECTED_KEY, String(file.id));
	}

	// id is a part of uri
	renderLater();
}

async function addToDb(file: TextFile) {
	try {
		return await db.addFile(file);
	}
	catch (err) {
		notSaved(err);
		return Math.max(0, ...files.map(file => file.id)) + 1;
	}
}

function notSaved(err: unknown) {
	console.error('graph db', err);
	message(i18n.notSaved);
}

function remember(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	}
	catch {}
}

function recall(key: string) {
	try {
		return localStorage.getItem(key);
	}
	catch {
		return null;
	}
}

// the editor keeps only \n
const normalize = ({name, text}: TextFile): TextFile => ({
	name,
	text: text.replace(/\r\n?/g, '\n'),
});

async function addAll(items: TextFile[]) {
	let last: StoredFile;

	for (const {name, text} of items.map(normalize)) {
		const exist = files.find(file => file.name === name);

		if (!exist) {
			last = {id: await addToDb({name, text}), name, text};
			files.push(last);
			continue;
		}

		last = exist;

		if (exist.text === text || !confirm(i18n.confirmReplace.replace('{name}', name))) continue;

		exist.text = text;
		save(exist);
		states.set(exist, createState(text));

		if (exist === current) {
			editor.setState(states.get(exist));
		}
	}

	if (last) {
		await show(last);
	}
}

/** The files of a folder or an archive take the place of all the others */
async function replaceAll(items: TextFile[]) {
	if (items.length === 0) {
		message(i18n.noFiles);
		return;
	}

	const list = items.map(normalize);

	const isLost = (file: StoredFile) => (
		file.text.trim() !== '' &&
		!list.some(({text}) => text === file.text)
	);

	if (files.some(isLost) && !confirm(i18n.confirmFolder)) return;

	try {
		files = await db.replaceFiles(list);
	}
	catch (err) {
		notSaved(err);
		files = list.map((file, i) => ({...file, id: i + 1}));
	}

	await show(files[0]);
}

async function show(file: StoredFile) {
	select(file);
	fitNext = true;

	// before the tab, otherwise it would start one more render of a stale graph
	const rendered = render();

	showTab('graph');
	await rendered;
}

function folderError(err: unknown) {
	console.error('graph folder', err);
	message(i18n.folderError);
}

async function addFromDisk(list: Iterable<File>) {
	const all = [...list];
	const good = all.filter(file => /\.(family|fml|txt)$/i.test(file.name));
	const zips = all.filter(isZip);
	const bad = all.filter(file => !good.includes(file) && !zips.includes(file));

	message(bad.length > 0 ? i18n.skipped.replace('{name}', bad.map(file => file.name).join(', ')) : '');

	const items = await Promise.all(
		good.map(async file => ({
			name: file.name,
			text: await file.text(),
		}))
	);

	if (zips.length === 0) {
		await addAll(items);
		return;
	}

	try {
		await replaceAll([...await openZips(zips), ...items]);
	}
	catch (err) {
		console.error('graph zip', err);
		message(i18n.zipError);
	}
}

// ---------- tabs, only on a narrow screen

const tabs = page.querySelectorAll<HTMLButtonElement>('[data-tab-button]');

type Tab = 'graph' | 'text' | 'diagram';

function showTab(name: Tab) {
	if (page.dataset.tab === name) return;

	page.dataset.tab = name;

	for (const button of tabs) {
		button.setAttribute('aria-pressed', String(button.dataset.tabButton === name));
	}

	if (stale) {
		renderStale();
	}
	else if (name === 'graph') {
		showCursor();
	}
}

function showCursor() {
	const item = highlightCursor();

	if (item) {
		ensureVisible(item);
	}

	return item;
}

for (const button of tabs) {
	button.onclick = () => showTab(button.dataset.tabButton as Tab);
}

// ---------- graph

/** Not 0 when the text was changed after the last `render()` */
let timer = 0;
let rendering: Promise<void> | null = null;
let changed = false;
/** The text was changed while the graph was not visible, so it was not drawn */
let stale = false;
/** The user has selected something in the text since then */
let selectedWhileStale = false;
/** The next graph is a new one, not a change of the previous */
let fitNext = false;

const narrow = matchMedia('(max-width: 800px)');

/** On a narrow screen the text takes the place of the graph and of the diagram */
const isGraphHidden = () => narrow.matches && page.dataset.tab === 'text';

function renderLater() {
	clearTimeout(timer);
	timer = 0;

	// drawing blocks the page, on a phone it is noticeable while typing
	if (isGraphHidden()) {
		stale = true;
		selectedWhileStale = false;
		update();
		return;
	}

	timer = window.setTimeout(render, RENDER_DELAY);
}

/** The graph has become visible */
async function renderStale() {
	const selected = selectedWhileStale;

	await render();

	// changed again in the meantime
	if (stale) return;

	const item = page.dataset.tab === 'graph' ? showCursor() : highlightCursor();

	if (item && selected) {
		fillSearch(item);
	}
}

// e.g. a phone was rotated
narrow.addEventListener('change', () => {
	if (stale && !isGraphHidden()) {
		renderStale();
	}
});

/** There is no sense to draw what is going to be drawn again */
const isOutdated = () => changed || stale || timer !== 0;

/** Resolves when the graph shows the latest text, or when it is changed again */
function render(): Promise<void> {
	clearTimeout(timer);
	timer = 0;
	changed = true;
	stale = false;
	selectedWhileStale = false;

	return rendering ??= (async function () {
		while (changed) {
			changed = false;

			try {
				const res = await layout(
					files.map(file => ({uri: toUri(file), text: file.text})),
					getFontRatio(),
				);

				if (isOutdated()) continue;

				const drawn = await renderFamilies(res.families, res.relations, isOutdated);

				if (!drawn) continue;

				// the first family, e.g. when it is typed in the empty editor
				const isFirst = !graph?.symbols.length;

				graph = res;
				docs = drawn;

				if (isFirst) {
					fitGraph();
				}

				highlightCursor();
				refreshRoute();
				update();

				if (fitNext) {
					fitNext = false;
					fitGraph();
				}

				if (messageBox.textContent === i18n.error) {
					message('');
				}
			}
			catch (err) {
				console.error('graph', err);
				message(i18n.error);
			}
		}

		rendering = null;
	})();
}

/** Shows the whole graph under the controls */
function fitGraph() {
	fit(controlsHeight());
}

function controlsHeight() {
	return Math.max(...['graph-searches', 'graph-tools'].map(bottomOf));
}

function bottomOf(id: string) {
	const el = $(id);

	return el.offsetTop + el.offsetHeight;
}

function message(text: string) {
	messageBox.textContent = text;
	messageBox.hidden = !text;
}

/** Puts the cursor on a name in its text and marks it on the graph */
function openText(uri: string, loc: Loc) {
	const file = byUri(uri);

	if (!file) return;

	if (file !== current) {
		select(file);
	}

	const pos = toOffset(editor.state.doc, loc.start);

	editor.dispatch({selection: {anchor: pos}});
	scrollToCursor();

	return highlightCursor();
}

onOpen(function (uri, loc) {
	const item = openText(uri, loc);

	if (item) {
		fillSearch(item);
	}

	// on a phone it would open the keyboard
	if (matchMedia('(hover: hover)').matches) {
		editor.focus();
	}
});

// ---------- search and the path between two persons

const searchParams = {
	text: i18n.search,
	getSymbols: () => graph?.symbols || [],
	onChange: () => updateRoute(true),
};

const from = createSearch({
	...searchParams,
	input: $<HTMLInputElement>('graph-search'),
	list: $('graph-found'),
	onSelect({uri, loc}) {
		const item = openText(uri, loc);

		if (item && !hasPath) {
			showClose(item);
		}
	},
});

const to = createSearch({
	...searchParams,
	input: $<HTMLInputElement>('graph-search-to'),
	list: $('graph-found-to'),
	// a surname is not enough here
	getSymbols: () => searchParams.getSymbols().filter(symbol => !symbol.family),
});

let hasPath = false;

const isRoute = () => page.classList.contains('route');

function nameOf(item: RenderFamily | RenderPerson) {
	return 'title' in item ?
		item.title.node.node.textContent :
		fullName(item.name.node.node.textContent, item.family.title.node.node.textContent);
}

function personAt({uri, line, char}: Place) {
	const item = docs.get(uri)?.get(line + ':' + char);

	return item && !('title' in item) ? item : null;
}

/** Puts a name which was selected on the graph or in the text to the search field */
function fillSearch(item: RenderFamily | RenderPerson) {
	const name = nameOf(item);

	if ('title' in item) {
		if (!isRoute()) {
			from.set(name, null);
		}

		return;
	}

	const place = {uri: item.family.uri, ...item.loc.start};

	if (!isRoute() || !from.person) {
		from.set(name, place);
	}
	// both are chosen, so it is just a look at the path
	else if (!to.person && !samePlace(from.person, place)) {
		to.set(name, place);
	}
}

/** `move` shows the whole path */
function updateRoute(move: boolean) {
	routeButton.hidden = !from.person;

	clearPaths();
	hasPath = false;

	if (messageBox.textContent === i18n.noPath) {
		message('');
	}

	if (!isRoute() || !from.person || !to.person) {
		toggleDiagram(false);
		return;
	}

	const steps = findPath(graph.connections, from.person, to.person);
	const path = steps?.map(personAt);

	if (!path || path.includes(null)) {
		toggleDiagram(false);
		message(i18n.noPath);
		return;
	}

	drawPath(path, closeRoute);
	hasPath = true;

	toggleDiagram(true);
	diagram.show(steps, graph.families, move);

	if (move) {
		// the diagram may have just taken a part of the graph
		resize();
		fitPersons(path, controlsHeight());
	}
}

/** The column with the path, a tab on a narrow screen */
function toggleDiagram(open: boolean) {
	page.classList.toggle('has-diagram', open);
	$('graph-diagram').hidden = !open;
	$('graph-diagram-tab').hidden = !open;
	updateDiagramButton();

	if (!open) {
		diagram.hide();

		if (page.dataset.tab === 'diagram') {
			showTab('graph');
		}
	}
}

/** The graph was drawn again */
function refreshRoute() {
	const getName = (place: Place) => {
		const person = personAt(place);

		return person ? nameOf(person) : undefined;
	};

	from.refresh(getName);
	to.refresh(getName);
	updateRoute(false);
}

function toggleRoute(open: boolean) {
	page.classList.toggle('route', open);
	$('graph-to').hidden = !open;
	routeButton.setAttribute('aria-expanded', String(open));
	to.set('', null);
	updateRoute(false);
}

function closeRoute() {
	toggleRoute(false);
}

routeButton.onclick = () => {
	toggleRoute(!isRoute());

	if (isRoute()) {
		to.focus();
	}
};

$('graph-route-close').onclick = closeRoute;

// ---------- controls

folderButton.hidden = !canOpenFolder;
folderButton.onclick = async () => {
	message('');

	try {
		const list = await openFolder();

		if (list) {
			await replaceAll(list);
		}
	}
	catch (err) {
		folderError(err);
	}
};

$('graph-open').onclick = () => input.click();

clearButton.onclick = async () => {
	if (files.some(file => file.text.trim() !== '') && !confirm(i18n.confirmClear)) return;

	message('');
	closeRoute();
	from.set('', null);
	files = [];
	select();
	render();

	await db.replaceFiles([]).catch(notSaved);
};

function setTitle(button: HTMLElement, text: string) {
	button.title = text;
	button.setAttribute('aria-label', text);
}

function toggleEditor(hidden: boolean) {
	page.classList.toggle('no-editor', hidden);
	setTitle(toggleButton, hidden ? i18n.showEditor : i18n.hideEditor);
	toggleButton.setAttribute('aria-expanded', String(!hidden));

	if (!hidden) {
		scrollToCursor();
	}
}

toggleEditor(recall(EDITOR_KEY) === 'hidden');

toggleButton.onclick = () => {
	const hidden = !page.classList.contains('no-editor');

	toggleEditor(hidden);
	remember(EDITOR_KEY, hidden ? 'hidden' : 'visible');
};

// phones do not know these extensions and may not let to choose such files
if (matchMedia('(pointer: coarse)').matches) {
	input.removeAttribute('accept');
}

input.onchange = async () => {
	await addFromDisk(input.files);
	input.value = '';
};

$('graph-example').onclick = () => addAll(i18n.examples);

$('graph-fit').onclick = fitGraph;

$('graph-diagram-fit').onclick = diagram.fit;

targetButton.onclick = () => {
	const item = highlightCursor();

	if (item) {
		showClose(item, 1.5);
	}
};

fullscreenButton.hidden = !document.fullscreenEnabled;
fullscreenButton.onclick = () => {
	if (document.fullscreenElement) {
		document.exitFullscreen();
	}
	else {
		page.requestFullscreen();
	}
};

document.addEventListener('fullscreenchange', () => {
	setTitle(fullscreenButton, document.fullscreenElement ? i18n.exitFullscreen : i18n.fullscreen);
});

function updateDiagramButton() {
	const visible = page.classList.contains('has-diagram') && !page.classList.contains('no-diagram');

	diagramButton.disabled = !page.classList.contains('has-diagram');
	diagramButton.setAttribute('aria-expanded', String(visible));
	setTitle(diagramButton, visible ? i18n.hideDiagram : i18n.showDiagram);
}

page.classList.toggle('no-diagram', recall(DIAGRAM_KEY) === 'hidden');
updateDiagramButton();

diagramButton.onclick = () => {
	const hidden = page.classList.toggle('no-diagram');

	updateDiagramButton();
	remember(DIAGRAM_KEY, hidden ? 'hidden' : 'visible');
};

const hasFiles = (data: DataTransfer | null) => data?.types.includes('Files');

document.addEventListener('dragover', e => {
	if (!hasFiles(e.dataTransfer)) return;

	e.preventDefault();
	page.classList.add('drop');
});

document.addEventListener('dragleave', e => {
	if (!e.relatedTarget) {
		page.classList.remove('drop');
	}
});

// capture, otherwise the editor would insert the text of the files
document.addEventListener('drop', e => {
	if (!hasFiles(e.dataTransfer)) return;

	e.preventDefault();
	e.stopPropagation();
	page.classList.remove('drop');

	const folder = fromDrop(e.dataTransfer);

	if (folder) {
		message('');
		folder.then(replaceAll).catch(folderError);
	}
	else {
		addFromDisk(e.dataTransfer.files);
	}
}, true);

document.addEventListener('paste', e => {
	if (!hasFiles(e.clipboardData)) return;

	e.preventDefault();
	e.stopPropagation();
	addFromDisk(e.clipboardData.files);
}, true);

// ---------- start

try {
	files = await db.getFiles();
}
catch (err) {
	notSaved(err);
}

const selected = Number(recall(SELECTED_KEY));

select(files.find(file => file.id === selected) || files[0]);

// the size of a person depends on the font, so it has to be loaded before
await document.fonts.load('12px "Roboto Mono"', 'XЖ').catch(() => {});
await render();
fitGraph();
