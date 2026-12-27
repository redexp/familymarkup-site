import type {Pos, Rect} from "../types";
import {zoom, root, families} from '../app';
import {RenderFamily} from "../render/RenderFamily.ts";
import type {RenderPerson} from "../render/RenderPerson.ts";

export function moveView(start: Pos, end?: Pos) {
	const p = zoom.getTransform();
	const z = p.scale;
	const x = (start.x - end.x) * z;
	const y = (start.y - end.y) * z;

	zoom.smoothMoveTo(p.x + x, p.y + y);
}

export function showRect(rect: Rect) {
	const {scale: currentZoom} = zoom.getTransform();

	const centerX = rect.x + (rect.width / 2);
	const centerY = rect.y + (rect.height / 2);

	const newPanX = (Number(root.width()) / 2) - (centerX * currentZoom);
	const newPanY = (Number(root.height()) / 2) - (centerY * currentZoom);

	zoom.moveTo(newPanX, newPanY);
}

/** Shows the whole graph, `top` is the height of the controls over it */
export function fit(top: number) {
	fitRect(families.node.getBBox(), top);
}

export function fitPersons(persons: RenderPerson[], top: number) {
	const rects = persons.map(p => p.rect);
	const x = Math.min(...rects.map(r => r.x));
	const y = Math.min(...rects.map(r => r.y));

	fitRect({
		x,
		y,
		width: Math.max(...rects.map(r => r.x + r.width)) - x,
		height: Math.max(...rects.map(r => r.y + r.height)) - y,
	}, top);
}

/** Never bigger than its normal size */
function fitRect({x, y, width, height}: Rect, top: number) {
	if (width === 0) return;

	const w = Number(root.width());
	const h = Number(root.height());
	const gap = 20;
	const scale = Math.max(
		zoom.getMinZoom(),
		Math.min(1, (w - gap * 2) / width, (h - gap * 2 - top) / height),
	);

	zoom.zoomAbs(0, 0, scale);

	showRect({x, y: y - top / scale, width, height: height + top / scale});
}

/** Same as showItem, but zooms in when the scale is smaller */
export function showClose(item: RenderFamily | RenderPerson, scale = 1) {
	if (zoom.getTransform().scale < scale) {
		zoom.zoomAbs(0, 0, scale);
	}

	showItem(item);
}

/** Moves the view only when the item is out of it */
export function ensureVisible(item: RenderFamily | RenderPerson) {
	const {x, y, width, height} = item instanceof RenderFamily ? item.title.rect : item.rect;
	const {x: left, y: top, scale} = zoom.getTransform();

	if (
		x * scale + left < 0 ||
		y * scale + top < 0 ||
		(x + width) * scale + left > Number(root.width()) ||
		(y + height) * scale + top > Number(root.height())
	) {
		showItem(item);
	}
}

export function showItem(item: RenderFamily | RenderPerson) {
	if (item instanceof RenderFamily) {
		showRect(item.title.rect);
	}
	else {
		showRect(item.rect);
	}
}
