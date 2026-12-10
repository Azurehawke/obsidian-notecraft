import { vaultPath, playgroundFiles } from "../src/playground";
import type { FileAdapter } from "../src/bridge";
import assert from "node:assert/strict";

assert.equal(vaultPath("NoteCraft", "browser:/NoteCraft/book/page/index.html"), "NoteCraft/book/page/index.html");
assert.equal(vaultPath("NoteCraft", "browser:/NoteCraft"), "NoteCraft");
assert.equal(vaultPath("NoteCraft", "browser:/NoteCraft/../secret"), null);
assert.equal(vaultPath("NoteCraft", "browser:/Other/page"), null);
assert.equal(vaultPath("NoteCraft", "/NoteCraft/page"), null);
console.log("paths: ok");

// A small in-memory adapter, to check the hook against the app's calls.
const store = new Map<string, Uint8Array>();
const dirs = new Set<string>(["NoteCraft"]);
const fs: FileAdapter = {
	list: async (dir) => ({
		files: [...store.keys()].filter((k) => k.startsWith(dir + "/") && !k.slice(dir.length + 1).includes("/")),
		folders: [...dirs].filter((d) => d.startsWith(dir + "/") && !d.slice(dir.length + 1).includes("/")),
	}),
	readBinary: async (p) => {
		const b = store.get(p);
		if (!b) throw new Error("missing " + p);
		return b.slice().buffer as ArrayBuffer;
	},
	writeBinary: async (p, data) => void store.set(p, new Uint8Array(data)),
	remove: async (p) => void store.delete(p),
	mkdir: async (p) => void dirs.add(p),
	rename: async () => {},
	stat: async (p) => (store.has(p) ? { size: store.get(p)!.length, mtime: 0, type: "file" } : dirs.has(p) ? { size: 0, mtime: 0, type: "folder" } : null),
};

(async () => {
	const errors: string[] = [];
	const api = playgroundFiles("NoteCraft", fs, (m) => errors.push(m));
	// The app writes without waiting, so these run back to back.
	void api.write("browser:/NoteCraft/book/page/index.html", new TextEncoder().encode("<p>one</p>"));
	void api.write("browser:/NoteCraft/book/page/index.html", new TextEncoder().encode("<p>two</p>"));
	void api.write("browser:/NoteCraft/book/_node.toml", new TextEncoder().encode("title = 'x'"));
	assert.deepEqual(await api.files("browser:/NoteCraft"), [
		"browser:/NoteCraft/book/_node.toml",
		"browser:/NoteCraft/book/page/index.html",
	]);
	assert.equal(new TextDecoder().decode(await api.read("browser:/NoteCraft/book/page/index.html")), "<p>two</p>");
	await api.remove("browser:/NoteCraft/book/_node.toml");
	assert.equal(store.has("NoteCraft/book/_node.toml"), false);
	await api.write("browser:/Elsewhere/x", new Uint8Array());
	assert.equal(errors.length, 1);
	console.log("hook: ok");
})();
