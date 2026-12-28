import type {GraphSymbol, Place} from './layout';
import {samePlace} from './path';

export type Found = {
	symbol: GraphSymbol,
	name: string,
	surname?: string,
	/** Only for namesakes */
	details?: boolean,
};

const LIMIT = 50;

/**
 * The same rules as in `workspace/symbol` of familymarkup-lsp: a name or a
 * surname starts with the query, two words are a name and a surname. Unlike
 * there, a surname can also go first.
 */
export function search(symbols: GraphSymbol[], query: string): Found[] {
	const parts = split(query);

	if (parts.length === 0) return [];

	const first = parts[0];
	const last = parts.at(-1);
	const list: Found[] = [];

	for (const symbol of symbols) {
		const {family, names = [], surnames} = symbol;

		if (family) {
			const surname = parts.length === 1 && find(surnames, first);

			if (surname) {
				list.push({symbol, name: surname});
			}

			continue;
		}

		if (parts.length === 1) {
			const name = find(names, first);

			if (name) {
				list.push({symbol, name, surname: surnames[0]});
			}

			continue;
		}

		for (const [n, s] of [[first, last], [last, first]]) {
			const name = find(names, n);
			const surname = name && find(surnames, s);

			if (surname) {
				list.push({symbol, name, surname});
				break;
			}
		}
	}

	list.sort((a, b) => (
		a.name.localeCompare(b.name) ||
		Number(!!b.symbol.family) - Number(!!a.symbol.family) ||
		(a.surname || '').localeCompare(b.surname || '')
	));

	for (let i = 1; i < list.length; i++) {
		const a = list[i - 1];
		const b = list[i];

		if (a.surname && a.name === b.name && a.surname === b.surname) {
			a.details = b.details = true;
		}
	}

	return list.slice(0, LIMIT);
}

function find(names: string[], query: string) {
	return names.find(name => name.toLowerCase().startsWith(query));
}

/** By spaces and by capital letters: `HarryPotter` is `harry` and `potter` */
function split(query: string) {
	return query
	.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
	.toLowerCase()
	.split(/\s+/)
	.filter(Boolean);
}

export type SearchText = {
	childOf: string,
	nothing: string,
};

export type SearchParams = {
	input: HTMLInputElement,
	list: HTMLElement,
	text: SearchText,
	getSymbols: () => GraphSymbol[],
	/** `person` may be another one now, or there may be no such person */
	onChange: () => void,
	onSelect?: (symbol: GraphSymbol) => void,
};

export type Search = ReturnType<typeof createSearch>;

/** Combobox with a list of suggestions under the input */
export function createSearch({input, list, text, getSymbols, onChange, onSelect}: SearchParams) {
	let items: Found[] = [];
	let active = 0;
	let person: Place | null = null;

	const setPerson = (place: Place | null) => {
		if (place === person || (place && person && samePlace(place, person))) return;

		person = place;
		onChange();
	};

	const close = () => {
		list.hidden = true;
		input.setAttribute('aria-expanded', 'false');
		input.removeAttribute('aria-activedescendant');
	};

	const setActive = (index: number) => {
		active = index;

		Array.from(list.children).forEach((el, i) => {
			el.setAttribute('aria-selected', String(i === index));
		});

		const el = list.children[index] as HTMLElement;

		input.setAttribute('aria-activedescendant', el.id);

		// not scrollIntoView, it would scroll the page too
		if (el.offsetTop < list.scrollTop) {
			list.scrollTop = el.offsetTop;
		}
		else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
			list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
		}
	};

	const update = () => {
		if (!input.value.trim()) {
			items = [];
			close();
			return;
		}

		items = search(getSymbols(), input.value);

		list.replaceChildren(...items.map((item, i) => {
			const li = document.createElement('li');

			li.id = `${list.id}-${i}`;
			li.setAttribute('role', 'option');
			li.append(element('b', item.name));

			if (item.surname) {
				li.append(' ', element('span', item.surname));
			}

			if (item.details) {
				const {child, sources} = item.symbol;

				li.append(element('small', child ? text.childOf.replace('{name}', sources) : sources));
			}

			li.onclick = () => choose(item);

			return li;
		}));

		list.hidden = false;
		list.scrollTop = 0;
		input.setAttribute('aria-expanded', 'true');

		if (items.length > 0) {
			setActive(0);
		}
		else {
			input.removeAttribute('aria-activedescendant');

			const li = element('li', text.nothing);

			li.className = 'nothing';
			list.append(li);
		}
	};

	const choose = ({name, surname, symbol}: Found) => {
		input.value = fullName(name, surname);
		close();
		// hides the keyboard of a phone
		input.blur();
		setPerson(symbol.family ? null : placeOf(symbol));
		onSelect?.(symbol);
	};

	input.addEventListener('input', () => {
		update();
		setPerson(findExact(getSymbols(), input.value));
	});

	input.addEventListener('focus', () => {
		input.select();
		update();
	});

	input.addEventListener('blur', close);

	// keeps the focus, otherwise the list is closed before the click
	list.addEventListener('mousedown', e => e.preventDefault());

	input.addEventListener('keydown', e => {
		if (e.key === 'Escape') {
			close();
			return;
		}

		if (e.isComposing || items.length === 0) return;

		if (list.hidden) {
			if (e.key === 'ArrowDown' || e.key === 'Enter') {
				e.preventDefault();
				update();
			}

			return;
		}

		switch (e.key) {
		case 'ArrowDown':
			setActive((active + 1) % items.length);
			break;

		case 'ArrowUp':
			setActive((active - 1 + items.length) % items.length);
			break;

		case 'Enter':
			choose(items[active]);
			break;

		default:
			return;
		}

		e.preventDefault();
	});

	return {
		/** The one whose full name is in the field */
		get person() {
			return person;
		},

		set(value: string, place: Place | null) {
			input.value = value;
			setPerson(place);
		},

		focus() {
			input.focus();
		},

		/** The text was changed, so the person may have moved or gone */
		refresh(getName: (place: Place) => string | undefined) {
			const {value} = input;

			if (person && (
				getName(person) === value ||
				withName(getSymbols(), value).some(symbol => samePlace(placeOf(symbol), person))
			)) return;

			setPerson(findExact(getSymbols(), value));
		},
	};
}

export function fullName(name: string, surname?: string) {
	return surname ? `${name} ${surname}` : name;
}

function placeOf({uri, loc}: GraphSymbol): Place {
	return {uri, ...loc.start};
}

function withName(symbols: GraphSymbol[], value: string) {
	const query = value.trim().replace(/\s+/g, ' ').toLowerCase();

	return symbols.filter(({names = [], surnames}) => (
		names.some(name => surnames.some(surname => fullName(name, surname).toLowerCase() === query))
	));
}

/** Namesakes have to be chosen from the list */
function findExact(symbols: GraphSymbol[], value: string) {
	const list = withName(symbols, value);

	return list.length === 1 ? placeOf(list[0]) : null;
}

function element(tag: string, text: string) {
	const el = document.createElement(tag);

	el.textContent = text;

	return el;
}
