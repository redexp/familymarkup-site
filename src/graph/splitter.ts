/** The same as in the columns of `Graph.astro` */
const MIN_COLUMN = 200;
const MIN_VIEW = 360;
const KEY_STEP = 20;

type Params = {
	/** The edge of the column, has to be inside of it */
	splitter: HTMLElement,
	/** The graph, it gives its space to the column */
	view: HTMLElement,
	/** 1 when the column grows to the right, -1 to the left */
	direction: 1 | -1,
	/** Of the last visit */
	width: string | null,
	/** `null` is for the default width */
	setWidth: (width: number | null) => void,
	onChange: (width: number | null) => void,
};

/** Changes the width of a column by a mouse, a finger or arrow keys, a double click resets it */
export function createSplitter({splitter, view, direction, width, setWidth, onChange}: Params) {
	const column = splitter.parentElement;

	let start: {x: number, width: number, max: number} | null = null;
	let current: number | null = null;

	const measure = (x: number) => ({
		x,
		width: column.offsetWidth,
		max: column.offsetWidth + view.offsetWidth - MIN_VIEW,
	});

	const move = ({width, max}: typeof start, delta: number) => {
		current = Math.round(Math.max(MIN_COLUMN, Math.min(max, width + delta * direction)));
		setWidth(current);
	};

	const stop = () => {
		if (!start) return;

		start = null;
		splitter.classList.remove('active');

		if (current !== null) {
			onChange(current);
		}
	};

	if (Number(width) > 0) {
		setWidth(Number(width));
	}

	// neither selects the text nor takes the focus from the editor
	splitter.onmousedown = e => e.preventDefault();

	splitter.onpointerdown = e => {
		if (e.button !== 0 || !e.isPrimary) return;

		start = measure(e.clientX);
		current = null;
		splitter.setPointerCapture(e.pointerId);
		splitter.classList.add('active');
	};

	splitter.onpointermove = e => {
		if (start && (current !== null || e.clientX !== start.x)) {
			move(start, e.clientX - start.x);
		}
	};

	// goes after pointerup and pointercancel too
	splitter.onlostpointercapture = stop;

	splitter.ondblclick = () => {
		setWidth(null);
		onChange(null);
	};

	splitter.onkeydown = e => {
		const delta = {ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP}[e.key];

		if (!delta) return;

		e.preventDefault();
		move(measure(0), delta);
		onChange(current);
	};

	new ResizeObserver(() => {
		const percent = column.offsetWidth / column.parentElement.offsetWidth * 100;

		splitter.setAttribute('aria-valuenow', String(Math.round(percent)));
	}).observe(column);
}
