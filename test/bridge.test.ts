import { resolveInside } from "../src/paths";
import { Autosaver } from "../src/debounce";
import { handle, FileAdapter } from "../src/bridge";
import assert from "node:assert/strict";

const cases: [string, string | null][] = [
	["quick-notes/page/index.html", "NoteCraft/quick-notes/page/index.html"],
	["../secret.md", null],
	["a/../../b", null],
	["/etc/passwd", null],
	["a\\b", null],
	["C:thing", null],
	["a//b", null],
	["", null],
	["a\0b", null],
];
for (const [rel, want] of cases) {
	assert.equal(resolveInside("NoteCraft", rel), want, rel);
}
console.log("paths: ok");

// Autosave: a burst of edits saves once, after the pause.
(async () => {
	const saved: string[] = [];
	const s = new Autosaver<string>(50, async (k, v) => void saved.push(`${k}=${v}`));
	s.schedule("p", "a");
	s.schedule("p", "b");
	s.schedule("p", "c");
	await new Promise((r) => setTimeout(r, 120));
	assert.deepEqual(saved, ["p=c"]);
	s.schedule("q", "x");
	await s.flush();
	assert.deepEqual(saved, ["p=c", "q=x"]);
	console.log("autosave: ok");

	// The bridge refuses paths outside the root and never touches the vault for them.
	const touched: string[] = [];
	const fs: FileAdapter = {
		list: async () => ({ files: [], folders: [] }),
		readBinary: async (p) => (touched.push(p), new ArrayBuffer(0)),
		writeBinary: async (p) => void touched.push(p),
		remove: async (p) => void touched.push(p),
		mkdir: async (p) => void touched.push(p),
		rename: async (a, b) => void touched.push(`${a}>${b}`),
		stat: async () => null,
	};
	const bad = await handle("NoteCraft", fs, { id: 1, op: "read", path: "../x" });
	assert.equal(bad.ok, false);
	const good = await handle("NoteCraft", fs, { id: 2, op: "write", path: "n/index.html", bytes: new ArrayBuffer(1) });
	assert.equal(good.ok, true);
	assert.deepEqual(touched, ["NoteCraft/n/index.html"]);
	console.log("bridge: ok");
})();
