import {G} from '@svgdotjs/svg.js';
import type {SvgFamily, SvgRelation} from "../types";
import {createBoundingPath} from "../lib/tree";
import {open} from "../lib/events";
import {themeColors} from '../theme';
import renderText from './text';
import renderPerson from './person';
import {families as container, pointers, clearAll} from '../app';
import {RenderFamily} from "./RenderFamily";
import {Docs} from "./Docs.ts";
import renderRelation from "./relation.ts";
import onClick from "../lib/onClick.ts";
import translate from "../lib/translate.ts";

const canHover = matchMedia('(hover: hover)').matches;

/** For how long the page may be blocked, ms */
const SLICE = 8;

/**
 * Draws aside, with pauses for the page to respond, and then replaces the
 * previous graph. Returns null and leaves it as it was, when in one of the
 * pauses `isOutdated`.
 */
export default async function renderFamilies(families: SvgFamily[], relations: SvgRelation[] | undefined, isOutdated: () => boolean): Promise<Docs | null> {
	const layers = {families: new G(), pointers: new G()};
	const steps = draw(families, relations, layers);

	let end = performance.now() + SLICE;
	let step = steps.next();

	while (!step.done) {
		if (performance.now() >= end) {
			await new Promise(done => setTimeout(done));

			if (isOutdated()) return null;

			end = performance.now() + SLICE;
		}

		step = steps.next();
	}

	clearAll();
	container.node.append(...layers.families.node.childNodes);
	pointers.node.append(...layers.pointers.node.childNodes);

	return step.value;
}

function* draw(families: SvgFamily[], relations: SvgRelation[] | undefined, layers: {families: G, pointers: G}): Generator<void, Docs> {
	const docs = new Docs();

	for (const f of families) {
		docs.addFamily(yield* drawFamily(layers.families, f, layers.pointers));
	}

	for (const rel of relations || []) {
		renderRelation(docs, rel, layers.pointers);
		yield;
	}

	return docs;
}

/** At once */
export function renderFamily(container: G, f: SvgFamily): RenderFamily {
	const steps = drawFamily(container, f, pointers);
	let step = steps.next();

	while (!step.done) {
		step = steps.next();
	}

	return step.value;
}

function* drawFamily(container: G, f: SvgFamily, pointers: G): Generator<void, RenderFamily> {
	const fg = container.group();
	fg.addClass('family');
	translate(fg, f.x, f.y);
	// on a touch screen mouseenter comes together with the tap, and moving the
	// node at this moment cancels the click
	if (canHover) {
		fg.on('mouseenter', function () {
			if (fg.next()) {
				fg.front();
			}
		});
	}

	const path = createBoundingPath(f);

	const bounding = fg.path(path.path);
	bounding.addClass('bounding');
	bounding.stroke({
		width: 2,
		dasharray: '4',
	});

	const {title: t} = f;

	const bgRect = fg.rect(t.width, t.height);
	bgRect.addClass('family-title-bg');
	bgRect.move(t.x, t.y);
	bgRect.fill('none');

	const uLine = fg.line(t.x, t.y + t.height, t.x + t.width, t.y + t.height);
	uLine.addClass('underline');

	const title = renderText(fg, t.name, 16, t);
	title.addClass('family-title');
	title.fill(themeColors.family.foreground);
	onClick(title, function () {
		open(rf.uri, rf.loc);
	});

	const rf = new RenderFamily(f, fg, title);

	for (const person of f.roots) {
		yield* renderPerson(rf, person, pointers);
	}

	return rf;
}
