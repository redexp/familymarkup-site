import type {Loc} from "../types";

type OpenListener = (uri: string, loc: Loc) => void;

const listeners: OpenListener[] = [];

/** A click on a family or a person, in the extension it opens the file */
export function open(uri: string, loc: Loc) {
	for (const cb of listeners) {
		cb(uri, loc);
	}
}

export function onOpen(cb: OpenListener) {
	listeners.push(cb);
}
