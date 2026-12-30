import type {Role} from './path';
import type {Rect, SvgFamily, SvgPerson} from './webview/types';

/** A person of the path with the family where the name is written */
export type Item = {
	role?: Role,
	person: SvgPerson,
	family: SvgFamily,
};

export type Line = {
	role: Role,
	/** From the previous person to the next one */
	from: Rect,
	to: Rect,
};

/** A row with its number at both ends */
export type Level = Rect & {number: number};

export type Diagram = Rect & {
	families: SvgFamily[],
	lines: Line[],
	levels: Level[],
};

// the same sizes as in layout/style.go of familymarkup-lsp
const PADDING = 10;
const FAMILY_GAP = 15;
const PERSON_HEIGHT = 30;
const ROW_GAP = 25;

const ROW_HEIGHT = PERSON_HEIGHT + ROW_GAP;

/** There is a sign between partners */
const COLUMN_GAP = 30;
/** There is a roof between siblings */
const TITLE_GAP = 30;
/** Of a number at the end of a row */
export const LEVEL_WIDTH = 30;

type Cell = Item & {row: number, column: number};

/** The columns of one family in a row, a path can come back to a family later */
type Block = {
	family: SvgFamily,
	cells: Cell[],
	widths: number[],
};

/**
 * Generations are rows: parents are above, children are below, all the others
 * are in the next column. So the path always goes from the left to the right.
 */
export default function layoutDiagram(items: Item[]): Diagram {
	const blocks = toBlocks(items);
	const rows = blocks.flatMap(({cells}) => cells.map(cell => cell.row));
	const top = Math.min(...rows);
	const count = Math.max(...rows) - top + 1;
	const toY = (row: number) => (row - top) * ROW_HEIGHT;

	const families: SvgFamily[] = [];
	const rects: Rect[] = [];

	let x = 0;

	for (const {family, cells, widths} of blocks) {
		const {title} = family;
		const inner = sum(widths) + COLUMN_GAP * (widths.length - 1);
		const width = Math.max(inner, title.width) + PADDING * 2;

		const y = toY(Math.min(...cells.map(cell => cell.row))) - TITLE_GAP - title.height - PADDING;
		const bottom = toY(Math.max(...cells.map(cell => cell.row))) + PERSON_HEIGHT + PADDING;
		const height = bottom - y;

		const roots = cells.map(({person, row, column}) => {
			const left = (width - inner) / 2 + sum(widths.slice(0, column)) + COLUMN_GAP * column;

			const rect = {
				x: left + (widths[column] - person.width) / 2,
				y: toY(row) - y,
				width: person.width,
				height: PERSON_HEIGHT,
			};

			rects.push({...rect, x: rect.x + x, y: rect.y + y});

			return {...person, ...rect, children: [], links: []};
		});

		families.push({
			...family,
			x,
			y,
			width,
			height,
			title: {...title, x: (width - title.width) / 2, y: PADDING},
			bounding: [
				{x: 0, y: 0},
				{x: width, y: 0},
				{x: width, y: height},
				{x: 0, y: height},
			],
			rows: [],
			roots,
		});

		x += width + FAMILY_GAP;
	}

	const y = Math.min(...families.map(f => f.y));
	const width = x - FAMILY_GAP + LEVEL_WIDTH * 2;

	return {
		x: -LEVEL_WIDTH,
		y,
		width,
		height: Math.max(...families.map(f => f.y + f.height)) - y,
		families,
		lines: items.slice(1).map(({role}, i) => ({role, from: rects[i], to: rects[i + 1]})),
		levels: Array.from({length: count}, (_, i) => ({
			x: -LEVEL_WIDTH,
			y: i * ROW_HEIGHT - ROW_GAP / 2,
			width,
			height: ROW_HEIGHT,
			number: i + 1,
		})),
	};
}

function toBlocks(items: Item[]) {
	const blocks: Block[] = [];

	let row = 0;
	let column = 0;
	// where the current column goes, it cannot turn back over its own persons
	let dir = 0;

	for (const item of items) {
		const step = item.role === 'parent' ? -1 : item.role === 'child' ? 1 : 0;

		if (blocks.length === 0 || item.role === 'same') {
			blocks.push({family: item.family, cells: [], widths: []});
			column = 0;
		}
		else if (step === 0 || step === -dir) {
			column++;
		}

		row += step;
		dir = step;

		const {cells, widths} = blocks.at(-1);

		cells.push({...item, row, column});
		widths[column] = Math.max(widths[column] || 0, item.person.width);
	}

	return blocks;
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
