// The page hook NoteCraft's web app already uses for its files (`globalThis.playgroundFiles`).
// With `files`, `read`, `write` and `remove` present, the app loads the notebook from them at start
// and writes every change back through them. This module provides those functions from the vault.
//
// The app's paths are `browser:/NoteCraft/...`. They map to `<root>/...` in the vault and are refused
// when they would leave the root. The app does not wait for writes, so every operation goes through
// one queue, in order, and a failure is reported instead of lost.

import { resolveInside } from "./paths";
import type { FileAdapter } from "./bridge";

const PREFIX = "browser:/NoteCraft";

/** The app's path to the vault path, or null when it isn't inside the notebook root. */
export function vaultPath(root: string, appPath: string): string | null {
	if (!appPath.startsWith(PREFIX + "/") && appPath !== PREFIX) return null;
	const rest = appPath === PREFIX ? "" : appPath.slice(PREFIX.length + 1);
	if (rest === "") return root;
	return resolveInside(root, rest);
}

/** Every file under a vault folder, as app paths. */
async function filesUnder(fs: FileAdapter, root: string, vaultDir: string, out: string[]) {
	const listing = await fs.list(vaultDir);
	for (const f of listing.files) {
		const rel = f.slice(root.length + 1);
		out.push(`${PREFIX}/${rel}`);
	}
	for (const d of listing.folders) await filesUnder(fs, root, d, out);
}

/** Runs each job after the one before it, so writes land in the order the app made them. */
export class SerialQueue {
	private tail: Promise<void> = Promise.resolve();

	constructor(private onError: (message: string) => void) {}

	run<T>(job: () => Promise<T>): Promise<T | undefined> {
		const next = this.tail.then(job).then(
			(v) => v,
			(e) => {
				this.onError(String((e as Error)?.message ?? e));
				return undefined;
			},
		);
		this.tail = next.then(() => undefined);
		return next;
	}
}

export interface PlaygroundFiles {
	files(prefix: string): Promise<string[]>;
	read(path: string): Promise<Uint8Array>;
	write(path: string, bytes: Uint8Array): Promise<void>;
	remove(path: string): Promise<void>;
	onOpen(callback: (path: string) => void): void;
}

/** The functions to install as `globalThis.playgroundFiles` in the app's page. */
export function playgroundFiles(root: string, fs: FileAdapter, onError: (message: string) => void): PlaygroundFiles {
	const queue = new SerialQueue(onError);
	const resolve = (appPath: string): string => {
		const v = vaultPath(root, appPath);
		if (!v) throw new Error(`outside the notebook: ${appPath}`);
		return v;
	};
	const mkdirs = async (vaultFile: string) => {
		const parts = vaultFile.split("/").slice(0, -1);
		let acc = "";
		for (const part of parts) {
			acc = acc ? `${acc}/${part}` : part;
			if (!(await fs.stat(acc))) await fs.mkdir(acc);
		}
	};
	return {
		files: (prefix) =>
			queue.run(async () => {
				const out: string[] = [];
				const start = vaultPath(root, prefix);
				if (start && (await fs.stat(start))) await filesUnder(fs, root, start, out);
				return out;
			}).then((r) => r ?? []),
		read: (path) =>
			queue.run(async () => new Uint8Array(await fs.readBinary(resolve(path)))).then((r) => r ?? new Uint8Array()),
		write: (path, bytes) =>
			queue.run(async () => {
				const v = resolve(path);
				await mkdirs(v);
				const copy = bytes.slice().buffer as ArrayBuffer;
				await fs.writeBinary(v, copy);
			}).then(() => undefined),
		remove: (path) =>
			queue.run(async () => {
				const v = resolve(path);
				if (await fs.stat(v)) await fs.remove(v);
			}).then(() => undefined),
		onOpen: () => {},
	};
}
