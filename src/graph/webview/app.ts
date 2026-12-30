import createPanZoom from 'panzoom';
import {SVG} from '@svgdotjs/svg.js';
import {container} from './container';
import zoomStep from './controllers/zoomStep.ts';

export const root = SVG().addTo(container);
export const stage = root.group();
export const families = stage.group().addClass('families');
export const pointers = stage.group().addClass('pointers');
export const paths = stage.group().addClass('paths');

resize();

export const zoomOptions = {
	minZoom: 0.1,
	maxZoom: 10,
	onDoubleClick: () => false,
	// otherwise panzoom cancels touchstart and a tap never becomes a click
	onTouch: () => false,
};

export const zoom = createPanZoom(stage.node, zoomOptions);

zoom.on('zoom', function() {
	const {scale: value} = zoom.getTransform();

	zoomStep(value, stage);
});

// keeps the center of the view, e.g. when a phone is rotated
new ResizeObserver(function () {
	const w = Number(root.width());
	const h = Number(root.height());

	resize();

	zoom.moveBy((Number(root.width()) - w) / 2, (Number(root.height()) - h) / 2, false);
}).observe(container);

export function resize() {
	const w = container.clientWidth;
	const h = container.clientHeight;

	root.size(w, h);
	root.viewbox(0, 0, w, h);
}

export function clearAll() {
	families.clear();
	pointers.clear();
}
