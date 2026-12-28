import goRuntime from './wasm/wasm_exec.js?url';
import wasm from './wasm/graph.wasm?url';

const scope = globalThis as any;

const ready = (async function () {
	// by url, so that the bundler does not touch its imports for node
	await import(/* @vite-ignore */ goRuntime);

	const res = await fetch(wasm);

	if (!res.ok) {
		throw new Error(`graph.wasm: ${res.status}`);
	}

	const go = new scope.Go();
	// not instantiateStreaming, because it depends on the Content-Type which a
	// static hosting may not know
	const {instance} = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject);

	// main() never returns, so it must not be awaited
	go.run(instance);
})();

// reported by the request which waits for it
ready.catch(() => {});

scope.onmessage = async function ({data: {files, fontRatio}}) {
	try {
		await ready;

		const graph = JSON.parse(scope.familymarkupGraph(JSON.stringify(files), fontRatio));

		scope.postMessage({graph});
	}
	catch (err) {
		scope.postMessage({error: String(err)});
	}
};
