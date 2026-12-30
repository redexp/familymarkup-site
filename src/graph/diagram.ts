import createPanZoom from 'panzoom';
import {SVG, type G} from '@svgdotjs/svg.js';
import type {Place} from './layout';
import type {Step} from './path';
import layoutDiagram, {LEVEL_WIDTH, type Diagram, type Item, type Line} from './diagramLayout';
import {zoomOptions} from './webview/app';
import {watchPan} from './webview/lib/onClick';
import loc2key from './webview/lib/loc2key';
import {toZoomStep} from './webview/controllers/zoomStep';
import {renderFamily} from './webview/render/families';
import {renderCircle, renderPlus} from './webview/render/arrow';
import type {SvgFamily, SvgPerson} from './webview/types';

/** From the top of siblings to the center of the circle between them */
const ROOF_HEIGHT = 19;
/** A long path is not shrunk to an unreadable size, it can be panned */
const MIN_FIT = 0.7;
const FIT_GAP = 15;

/** The path between two persons, `getTop` is the height of the controls over it */
export function createDiagram(container: HTMLElement, getTop: () => number) {
	const root = SVG().addTo(container);
	const stage = root.group();
	/** Persons and families, a family can be there several times */
	const items: {key: string, group: G}[] = [];

	let current: Diagram | null = null;
	let shown = '';
	let marked: Place | null = null;

	const zoom = createPanZoom(stage.node, zoomOptions);

	watchPan(zoom);

	zoom.on('zoom', function () {
		stage.attr('data-zoom-step', toZoomStep(zoom.getTransform().scale));
	});

	const resize = () => {
		root.size(container.clientWidth, container.clientHeight);
		root.viewbox(0, 0, container.clientWidth, container.clientHeight);
	};

	resize();

	// keeps the center of the view, the same as the graph
	new ResizeObserver(function () {
		const w = Number(root.width());
		const h = Number(root.height());

		resize();

		// it was hidden, so there was nothing to fit in
		if (w === 0) {
			fit(MIN_FIT);
			return;
		}

		zoom.moveBy((Number(root.width()) - w) / 2, (Number(root.height()) - h) / 2, false);
	}).observe(container);

	const fit = (minScale: number) => {
		if (!current || container.clientWidth === 0) return;

		const {x, y, width, height} = current;
		const controls = getTop();
		const w = Number(root.width());
		const h = Number(root.height()) - controls;
		const scale = Math.min(1, Math.max(
			minScale,
			Math.min((w - FIT_GAP * 2) / width, (h - FIT_GAP * 2) / height),
		));

		// the first person stays in the view
		const left = Math.max(FIT_GAP, (w - width * scale) / 2);
		const top = controls + Math.max(FIT_GAP, (h - height * scale) / 2);

		zoom.zoomAbs(0, 0, scale);
		zoom.moveTo(left - x * scale, top - y * scale);
	};

	const updateMark = () => {
		for (const {key, group} of items) {
			group.node.classList.toggle('highlight', !!marked && key === keyOf(marked));
		}
	};

	const clear = () => {
		stage.clear();
		items.length = 0;
	};

	return {
		/** `move` shows the path from its start */
		show(path: Step[], families: SvgFamily[], move: boolean) {
			const persons = toItems(path, families);
			const diagram = layoutDiagram(persons);
			const key = persons.map(({role, person}) => `${role} ${person.name}`).join();

			current = diagram;
			clear();
			renderLevels(stage, diagram);

			const group = stage.group();

			for (const f of diagram.families) {
				const family = renderFamily(group, f);

				for (const {loc, group} of [family, ...family.persons.values()]) {
					items.push({key: keyOf({uri: f.uri, ...loc.start}), group});
				}
			}

			const lines = stage.group().addClass('diagram-lines');

			for (const line of diagram.lines) {
				renderLine(lines, line);
			}

			updateMark();

			if (move || key !== shown) {
				resize();
				fit(MIN_FIT);
			}

			shown = key;
		},

		hide() {
			current = null;
			shown = '';
			clear();
		},

		/** Shows the whole path, however small it is */
		fit() {
			fit(zoom.getMinZoom());
		},

		/** The same person or family as on the graph */
		highlight(place: Place | null) {
			marked = place;
			updateMark();
		},
	};
}

const keyOf = ({uri, line, char}: Place) => `${uri}:${line}:${char}`;

function toItems(path: Step[], families: SvgFamily[]): Item[] {
	const map = new Map<string, Item>();

	const add = (family: SvgFamily, list: SvgPerson[]) => {
		for (const person of list) {
			map.set(family.uri + ':' + loc2key(person.loc), {family, person});
			add(family, person.children || []);
		}
	};

	for (const family of families) {
		add(family, family.roots);
	}

	return path.map(step => ({...map.get(keyOf(step)), role: step.role}));
}

function renderLevels(g: G, {levels}: Diagram) {
	for (const {x, y, width, height, number} of levels) {
		if (number % 2 === 0) {
			g
			.rect(width, height)
			.move(x, y)
			.addClass('level');
		}

		for (const center of [x + LEVEL_WIDTH / 2, x + width - LEVEL_WIDTH / 2]) {
			g
			.plain(String(number))
			.amove(center, y + height / 2)
			.addClass('level-number');
		}
	}
}

function renderLine(g: G, {role, from: a, to: b}: Line) {
	const top = (r: typeof a) => ({x: r.x + r.width / 2, y: r.y});
	const bottom = (r: typeof a) => ({x: r.x + r.width / 2, y: r.y + r.height});

	const draw = (d: string) => {
		g
		.path(d)
		.addClass('arrow')
		.fill('none')
		.stroke({width: 2, linejoin: 'round'});
	};

	if (role === 'parent' || role === 'child') {
		const from = bottom(role === 'child' ? a : b);
		const to = top(role === 'child' ? b : a);
		const h = (to.y - from.y) * 0.75;

		draw(`M${from.x} ${from.y}C${from.x} ${from.y + h} ${to.x} ${to.y - h} ${to.x} ${to.y}`);
		return;
	}

	if (role === 'sibling') {
		const from = top(a);
		const to = top(b);
		const peak = {x: (from.x + to.x) / 2, y: from.y - ROOF_HEIGHT};

		draw(`M${from.x} ${from.y}L${peak.x} ${peak.y}L${to.x} ${to.y}`);
		renderCircle(g, peak);
		return;
	}

	const y = a.y + a.height / 2;
	const from = a.x + a.width;

	draw(`M${from} ${y}H${b.x}`);

	if (role === 'partner') {
		renderPlus(g, {x: (from + b.x) / 2, y});
	}
}
