import type {Docs} from "../render/Docs.ts";
import type {Loc} from "../types";
import {root} from '../app.ts';

const CLASS = 'highlight';

/** Marks the item under the cursor of the editor and returns it */
export default function highlight(docs: Docs, uri: string, pos: Loc['start']) {
	root.node.querySelectorAll('.' + CLASS).forEach(function (el) {
		el.classList.remove(CLASS);
	});

	const item = docs.get(uri)?.byPos(pos);

	item?.group.addClass(CLASS);

	return item;
}
