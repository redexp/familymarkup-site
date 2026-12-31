// Builds ../wasm into src/graph/wasm/graph.wasm and copies the matching
// wasm_exec.js next to it. Both are not in git, so it has to be run before the
// first `pnpm dev` or `pnpm build`, and after every change in ../wasm.
//
//   pnpm build:wasm             # tests + build
//   pnpm build:wasm --no-test
//
// TinyGo needs wasm-opt from binaryen on PATH, or WASMOPT pointing at it.
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {gzipSync} from 'node:zlib';

const {values: args} = parseArgs({
	options: {
		test: {type: 'boolean', default: true},
	},
	allowNegative: true,
});

const root = resolve(import.meta.dirname, '..');
const wasmDir = join(root, 'wasm');
const outDir = join(root, 'src/graph/wasm');
const wasm = join(outDir, 'graph.wasm');

if (args.test) {
	run('go', ['test', '.'], wasmDir, {EXAMPLES: join(root, 'src/examples/*/*.family')});
}

mkdirSync(outDir, {recursive: true});
// the layout is recursive, the default stack is enough only for 9 generations
run('tinygo', ['build', '-o', wasm, '-target', 'wasm', '-opt=z', '-no-debug', '-stack-size=2MB', '.'], wasmDir);
copyFileSync(join(read('tinygo', ['env', 'TINYGOROOT']), 'targets/wasm_exec.js'), join(outDir, 'wasm_exec.js'));

const bytes = readFileSync(wasm);

console.log(`graph.wasm ${kb(bytes)} KB, ${kb(gzipSync(bytes))} KB gzipped`);

function run(cmd, params, cwd, env = {}) {
	execFileSync(cmd, params, {cwd, stdio: 'inherit', env: {...process.env, ...env}});
}

function read(cmd, params) {
	return execFileSync(cmd, params, {encoding: 'utf8'}).trim();
}

function kb({length}) {
	return Math.round(length / 1024);
}
