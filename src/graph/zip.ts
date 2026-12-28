export type ZipEntry = {path: string, text: () => Promise<string>};

const END = 0x06054b50;
const END_SIZE = 22;
const ENTRY = 0x02014b50;
const ENTRY_SIZE = 46;
const LOCAL = 0x04034b50;
const LOCAL_SIZE = 30;
const UNICODE_PATH = 0x7075;

const ENCRYPTED = 1;
const UTF8 = 1 << 11;

const STORED = 0;
const DEFLATED = 8;

/**
 * Lists the files of an archive. Only the list is read here, a file is unpacked
 * when its text is asked for, so the size of the other files does not matter.
 */
export async function readZip(zip: Blob): Promise<ZipEntry[]> {
	const {count, offset, size} = await findList(zip);
	const view = await read(zip, offset, size);
	const list: ZipEntry[] = [];

	for (let i = 0, pos = 0; i < count; i++) {
		if (view.getUint32(pos, true) !== ENTRY) {
			throw new Error('zip: broken list of files');
		}

		const flags = view.getUint16(pos + 8, true);
		const method = view.getUint16(pos + 10, true);
		const packed = view.getUint32(pos + 20, true);
		const nameSize = view.getUint16(pos + 28, true);
		const extraSize = view.getUint16(pos + 30, true);
		const commentSize = view.getUint16(pos + 32, true);
		const start = view.getUint32(pos + 42, true);

		const name = bytes(view, pos + ENTRY_SIZE, nameSize);
		const extra = bytes(view, pos + ENTRY_SIZE + nameSize, extraSize);
		// some old programs for Windows do not follow the standard
		const path = decodeName(name, extra, flags).replaceAll('\\', '/');

		pos += ENTRY_SIZE + nameSize + extraSize + commentSize;

		if (path.endsWith('/')) continue;

		list.push({
			path,
			async text() {
				if (flags & ENCRYPTED) {
					throw new Error(`zip: ${path} is encrypted`);
				}

				return unpack(await findData(zip, start, packed), method);
			},
		});
	}

	return list;
}

/** The record about the list is the last one, only a comment may go after it */
async function findList(zip: Blob) {
	const start = Math.max(0, zip.size - END_SIZE - 0xffff);
	const view = await read(zip, start, zip.size - start);

	for (let pos = view.byteLength - END_SIZE; pos >= 0; pos--) {
		if (view.getUint32(pos, true) !== END) continue;
		// the same bytes in the comment
		if (pos + END_SIZE + view.getUint16(pos + 20, true) !== view.byteLength) continue;

		const count = view.getUint16(pos + 10, true);
		const size = view.getUint32(pos + 12, true);
		const offset = view.getUint32(pos + 16, true);

		if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
			throw new Error('zip: zip64 is not supported');
		}

		return {count, size, offset};
	}

	throw new Error('zip: not an archive');
}

/** Lengths of the name and extra may differ from the ones in the list */
async function findData(zip: Blob, start: number, size: number) {
	const view = await read(zip, start, LOCAL_SIZE);

	if (view.getUint32(0, true) !== LOCAL) {
		throw new Error('zip: broken file');
	}

	const from = start + LOCAL_SIZE + view.getUint16(26, true) + view.getUint16(28, true);

	if (from + size > zip.size) {
		throw new Error('zip: broken file');
	}

	return zip.slice(from, from + size);
}

function unpack(data: Blob, method: number): Promise<string> {
	if (method === STORED) return data.text();

	if (method !== DEFLATED) {
		throw new Error(`zip: compression method ${method} is not supported`);
	}

	return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

/**
 * Without the flag the encoding is unknown: macOS writes utf-8, and Windows the
 * code page of the system, which is 866 for the Cyrillic ones.
 */
function decodeName(name: Uint8Array<ArrayBuffer>, extra: Uint8Array<ArrayBuffer>, flags: number) {
	if (flags & UTF8) return new TextDecoder().decode(name);

	const unicode = findUnicodePath(extra);

	if (unicode) return new TextDecoder().decode(unicode);

	try {
		return new TextDecoder('utf-8', {fatal: true}).decode(name);
	}
	catch {
		return new TextDecoder('ibm866').decode(name);
	}
}

function findUnicodePath(extra: Uint8Array<ArrayBuffer>) {
	const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);

	for (let pos = 0; pos + 4 <= extra.length;) {
		const id = view.getUint16(pos, true);
		const size = view.getUint16(pos + 2, true);

		// a version and a checksum go before the name
		if (id === UNICODE_PATH && size > 5) return extra.subarray(pos + 9, pos + 4 + size);

		pos += 4 + size;
	}

	return null;
}

async function read(zip: Blob, start: number, size: number) {
	return new DataView(await zip.slice(start, start + size).arrayBuffer());
}

function bytes(view: DataView<ArrayBuffer>, start: number, size: number) {
	return new Uint8Array(view.buffer, start, size);
}
