export type TextFile = {name: string, text: string};

const FAMILY = /\.(family|fml)$/i;

// not a place for family trees, but may have thousands of files
const isSkipped = (name: string) => name.startsWith('.') || name === 'node_modules';

const canPick = 'showDirectoryPicker' in window;

/** Phones and old browsers may have neither of the ways */
export const canOpenFolder = canPick || 'webkitdirectory' in HTMLInputElement.prototype;

/**
 * Asks for a folder and finds all the family files in it and in its subfolders.
 * Resolves with null when nothing was chosen.
 */
export async function openFolder(): Promise<TextFile[] | null> {
	if (!canPick) return openWithInput();

	try {
		const dir = await (window as any).showDirectoryPicker({id: 'familymarkup', mode: 'read'});

		return await readAll(await fromHandle(dir, ''));
	}
	catch (err) {
		if ((err as Error).name === 'AbortError') return null;

		throw err;
	}
}

/** Firefox and Safari: the browser lists the files itself */
function openWithInput(): Promise<TextFile[] | null> {
	return new Promise((done, fail) => {
		const input = document.createElement('input');

		input.type = 'file';
		input.webkitdirectory = true;
		input.oncancel = () => done(null);
		input.onchange = () => {
			const list: Found[] = [];

			for (const file of input.files) {
				const path = file.webkitRelativePath.split('/').slice(1);

				if (FAMILY.test(file.name) && !path.some(isSkipped)) {
					list.push({path: path.join('/'), file});
				}
			}

			readAll(list).then(done, fail);
		};

		input.click();
	});
}

/** Must be called synchronously in a drop event, null when there are no folders */
export function fromDrop(data: DataTransfer): Promise<TextFile[]> | null {
	const entries = [...data.items].map(item => item.webkitGetAsEntry()).filter(Boolean);

	if (!entries.some(entry => entry.isDirectory)) return null;

	return (async function () {
		const list = await Promise.all(entries.map(entry => fromEntry(entry, '')));

		return readAll(list.flat());
	})();
}

type Found = {path: string, file: File};

function readAll(list: Found[]): Promise<TextFile[]> {
	list.sort((a, b) => a.path.localeCompare(b.path));

	return Promise.all(list.map(async ({path, file}) => ({
		name: path,
		text: await file.text(),
	})));
}

async function fromHandle(dir: any, path: string): Promise<Found[]> {
	const list: Found[] = [];

	for await (const item of dir.values()) {
		if (isSkipped(item.name)) continue;

		if (item.kind === 'directory') {
			list.push(...await fromHandle(item, path + item.name + '/'));
		}
		else if (FAMILY.test(item.name)) {
			list.push({path: path + item.name, file: await item.getFile()});
		}
	}

	return list;
}

async function fromEntry(entry: FileSystemEntry, path: string): Promise<Found[]> {
	if (isSkipped(entry.name)) return [];

	if (entry.isFile) {
		if (!FAMILY.test(entry.name)) return [];

		const file = await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail));

		return [{path: path + entry.name, file}];
	}

	const reader = (entry as FileSystemDirectoryEntry).createReader();
	const list: Found[] = [];

	// gives them in portions, an empty one is the end
	for (;;) {
		const items = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));

		if (items.length === 0) return list;

		for (const item of items) {
			list.push(...await fromEntry(item, path + entry.name + '/'));
		}
	}
}
