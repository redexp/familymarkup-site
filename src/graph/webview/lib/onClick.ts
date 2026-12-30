import type {Element} from "@svgdotjs/svg.js";
import type {PanZoom} from 'panzoom';
import {zoom} from '../app.ts';

let pan = false;

/** A click at the end of panning is not a click */
export function watchPan(zoom: PanZoom) {
	zoom.on('pan', function () {
		pan = true;
	});
}

watchPan(zoom);

const mousedown = () => {
	pan = false;
};

export default function onClick(node: Element, cb: (e: Event) => void) {
	node.on('mousedown', mousedown);
	node.on('click', function (e) {
		if (pan) return;

		cb(e);
	});
}
