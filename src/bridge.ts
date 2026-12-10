import { resolveInside } from "./paths";

/** Minimal slice of Obsidian's DataAdapter that the bridge uses. */
export interface FileAdapter {
	list(path: string): Promise<{ files: string[]; folders: string[] }>;
	readBinary(path: string): Promise<ArrayBuffer>;
	writeBinary(path: string, data: ArrayBuffer): Promise<void>;
	remove(path: string): Promise<void>;
	mkdir(path: string): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	stat(path: string): Promise<{ size: number; mtime: number; type: string } | null>;
}

export type Request =
	| { id: number; op: "list"; path: string }
	| { id: number; op: "read"; path: string }
	| { id: number; op: "write"; path: string; bytes: ArrayBuffer }
	| { id: number; op: "remove"; path: string }
	| { id: number; op: "mkdir"; path: string }
	| { id: number; op: "rename"; from: string; to: string };

export type Reply =
	| { id: number; ok: true; entries?: { name: string; kind: "file" | "dir"; size: number; mtime: number }[]; bytes?: ArrayBuffer }
	| { id: number; ok: false; error: string };

const basename = (p: string) => p.split("/").pop() ?? p;

/** Serves one request from the app. Every path is checked against the notebook root first. */
export async function handle(root: string, fs: FileAdapter, req: Request): Promise<Reply> {
	try {
		if (req.op === "rename") {
			const from = resolveInside(root, req.from);
			const to = resolveInside(root, req.to);
			if (!from || !to) return refuse(req.id, req.from);
			await fs.rename(from, to);
			return { id: req.id, ok: true };
		}
		const path = resolveInside(root, req.path);
		if (!path) return refuse(req.id, req.path);
		switch (req.op) {
			case "list": {
				const listing = await fs.list(path);
				const entries = [];
				for (const f of listing.files) {
					const st = await fs.stat(f);
					entries.push({ name: basename(f), kind: "file" as const, size: st?.size ?? 0, mtime: st?.mtime ?? 0 });
				}
				for (const d of listing.folders) entries.push({ name: basename(d), kind: "dir" as const, size: 0, mtime: 0 });
				return { id: req.id, ok: true, entries };
			}
			case "read":
				return { id: req.id, ok: true, bytes: await fs.readBinary(path) };
			case "write":
				await fs.writeBinary(path, req.bytes);
				return { id: req.id, ok: true };
			case "remove":
				await fs.remove(path);
				return { id: req.id, ok: true };
			case "mkdir":
				await fs.mkdir(path);
				return { id: req.id, ok: true };
		}
	} catch (e) {
		return { id: req.id, ok: false, error: String((e as Error)?.message ?? e) };
	}
}

function refuse(id: number, path: string): Reply {
	return { id, ok: false, error: `path outside the notebook: ${path}` };
}
