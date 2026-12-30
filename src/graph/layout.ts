import type {Loc, SvgFamily, SvgRelation} from './webview/types';

export type GraphFile = {uri: string, text: string};

/** A family, or a person when there is no `family` */
export type GraphSymbol = {
	family?: boolean,
	uri: string,
	loc: Loc,
	names?: string[],
	surnames: string[],
	child?: boolean,
	sources?: string,
};

/** Where a name is written, it is also an id of a person */
export type Place = {uri: string, line: number, char: number};

/** All the persons of a group are connected with each other */
export type Connections = {
	persons: Place[],
	groups: Group[],
};

/** Ids of partners and then of their children, 0 `partners` for the same person in two families */
export type Group = {
	persons: number[],
	partners: number,
};

/** A name or a surname in a text, `target` is where it was introduced */
export type Mention = {
	uri: string,
	loc: Loc,
	target: Place,
};

export type Graph = {
	families: SvgFamily[],
	relations: SvgRelation[],
	symbols: GraphSymbol[],
	connections: Connections,
	mentions: Mention[],
};

let worker: Worker | null = null;

/** Only one call at a time, the next one should wait for the result. */
export default function layout(files: GraphFile[], fontRatio: number): Promise<Graph> {
	worker ??= new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});

	return new Promise((done, fail) => {
		// a panic in Go leaves the instance broken, the next call needs a new one
		const reset = (message: string) => {
			worker.terminate();
			worker = null;

			fail(new Error(message));
		};

		worker.onerror = e => reset(e.message || 'worker failed');

		worker.onmessage = ({data}) => {
			if (data.error) {
				reset(data.error);
			}
			else {
				done(data.graph);
			}
		};

		worker.postMessage({files, fontRatio});
	});
}
