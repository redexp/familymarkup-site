import type {G} from '@svgdotjs/svg.js';

/**
 * Not `g.translate()`, it measures the element to find an origin which a
 * translation does not need. Every measure in the middle of drawing makes the
 * browser lay out everything drawn so far.
 */
export default function translate(g: G, x: number, y: number) {
	return g.attr('transform', `translate(${x} ${y})`);
}
