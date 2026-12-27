import type {Connections, Place} from './layout';

export const samePlace = (a: Place, b: Place) => (
	a.uri === b.uri && a.line === b.line && a.char === b.char
);

/**
 * The shortest way from one person to another, the same as `svg/path` of
 * familymarkup-lsp: spouses, their children and the same person in another
 * family are one step away from each other.
 */
export function findPath({persons, groups}: Connections, from: Place, to: Place): Place[] | null {
	const start = persons.findIndex(p => samePlace(p, from));
	const end = persons.findIndex(p => samePlace(p, to));

	if (start === -1 || end === -1 || start === end) return null;

	const groupsOf: number[][][] = persons.map(() => []);

	for (const group of groups) {
		for (const id of group) {
			groupsOf[id].push(group);
		}
	}

	const prev = new Map<number, number>([[start, -1]]);

	// a Map can be extended while it is iterated
	for (const id of prev.keys()) {
		if (id === end) break;

		for (const group of groupsOf[id]) {
			for (const next of group) {
				if (!prev.has(next)) {
					prev.set(next, id);
				}
			}
		}
	}

	if (!prev.has(end)) return null;

	const path: Place[] = [];

	for (let id = end; id !== -1; id = prev.get(id)) {
		path.unshift(persons[id]);
	}

	return path;
}
