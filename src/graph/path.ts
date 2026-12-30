import type {Connections, Group, Place} from './layout';

export const samePlace = (a: Place, b: Place) => (
	a.uri === b.uri && a.line === b.line && a.char === b.char
);

/** Who a person is to the previous one in the path, `same` is the same person in another family */
export type Role = 'partner' | 'parent' | 'child' | 'sibling' | 'same';

/** The first one has no role */
export type Step = Place & {role?: Role};

/**
 * The shortest way from one person to another, the same as `svg/path` of
 * familymarkup-lsp: spouses, their children and the same person in another
 * family are one step away from each other.
 */
export function findPath({persons, groups}: Connections, from: Place, to: Place): Step[] | null {
	const start = persons.findIndex(p => samePlace(p, from));
	const end = persons.findIndex(p => samePlace(p, to));

	if (start === -1 || end === -1 || start === end) return null;

	const groupsOf: Group[][] = persons.map(() => []);

	for (const group of groups) {
		for (const id of group.persons) {
			groupsOf[id].push(group);
		}
	}

	const prev = new Map<number, {id: number, role?: Role}>([[start, {id: -1}]]);

	// a Map can be extended while it is iterated
	for (const id of prev.keys()) {
		if (id === end) break;

		for (const group of groupsOf[id]) {
			for (const next of group.persons) {
				if (!prev.has(next)) {
					prev.set(next, {id, role: roleOf(group, id, next)});
				}
			}
		}
	}

	if (!prev.has(end)) return null;

	const path: Step[] = [];

	for (let id = end; id !== -1; id = prev.get(id).id) {
		path.unshift({...persons[id], role: prev.get(id).role});
	}

	return path;
}

function roleOf({persons, partners}: Group, id: number, next: number): Role {
	if (partners === 0) return 'same';

	const isPartner = persons.indexOf(id) < partners;
	const isNextPartner = persons.indexOf(next) < partners;

	if (isPartner) return isNextPartner ? 'partner' : 'child';

	return isNextPartner ? 'parent' : 'sibling';
}
