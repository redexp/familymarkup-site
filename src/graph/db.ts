export type StoredFile = {
	id: number,
	name: string,
	text: string,
};

const STORE = 'files';

let db: Promise<IDBDatabase>;

function open(): Promise<IDBDatabase> {
	return db ??= new Promise((done, fail) => {
		const req = indexedDB.open('familymarkup', 1);

		req.onupgradeneeded = () => {
			req.result.createObjectStore(STORE, {keyPath: 'id', autoIncrement: true});
		};
		req.onsuccess = () => done(req.result);
		req.onerror = () => fail(req.error);
	});
}

async function run<T>(mode: IDBTransactionMode, cb: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const tx = (await open()).transaction(STORE, mode);
	const req = cb(tx.objectStore(STORE));

	return new Promise((done, fail) => {
		tx.oncomplete = () => done(req.result);
		tx.onerror = tx.onabort = () => fail(tx.error);
	});
}

export function getFiles(): Promise<StoredFile[]> {
	return run('readonly', store => store.getAll());
}

export function addFile(file: Omit<StoredFile, 'id'>): Promise<number> {
	return run('readwrite', store => store.add(file) as IDBRequest<number>);
}

export function saveFile(file: StoredFile) {
	return run('readwrite', store => store.put(file));
}

export function deleteFile(id: number) {
	return run('readwrite', store => store.delete(id));
}

/** Leaves only the given files, all or nothing */
export async function replaceFiles(files: Array<Omit<StoredFile, 'id'>>): Promise<StoredFile[]> {
	const tx = (await open()).transaction(STORE, 'readwrite');
	const store = tx.objectStore(STORE);

	store.clear();

	const list = files.map(file => ({file, req: store.add(file) as IDBRequest<number>}));

	return new Promise((done, fail) => {
		tx.oncomplete = () => done(list.map(({file, req}) => ({...file, id: req.result})));
		tx.onerror = tx.onabort = () => fail(tx.error);
	});
}
