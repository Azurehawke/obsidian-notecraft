// The NoteCraft app in an Obsidian tab. The app runs in an iframe; its files come from the vault
// through the page hook in `playground.ts` (installed on the window as HOOK_NAME before the app starts).

import { ItemView, Notice, WorkspaceLeaf, type Plugin } from "obsidian";
import { loadApp } from "./app";
import { makeFrameUrls, revokeFrameUrls, type FrameUrls } from "./frame";
import { playgroundFiles } from "./playground";

export const APP_VIEW = "notecraft-app";
export const ROOT = "NoteCraft";
export const HOOK_NAME = "__notecraftPlaygroundFiles";

// Runs before the app: the app reads `globalThis.playgroundFiles`. Each wrapper is an async function
// of the iframe's own realm, so the promises the app receives are its own.
const PREAMBLE = `
// The app skips its Welcome notebook here: the vault's NoteCraft folder is the notebook.
globalThis.notecraftObsidian = true;
globalThis.playgroundFiles = {
  files: async (prefix) => await parent.${HOOK_NAME}.files(prefix),
  read: async (path) => new Uint8Array(await parent.${HOOK_NAME}.read(path)),
  write: async (path, bytes) => await parent.${HOOK_NAME}.write(path, new Uint8Array(bytes)),
  remove: async (path) => await parent.${HOOK_NAME}.remove(path),
  onOpen: () => {},
};`;

export class NoteCraftAppView extends ItemView {
	private urls: FrameUrls | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: Plugin,
	) {
		super(leaf);
	}

	getViewType() {
		return APP_VIEW;
	}
	getDisplayText() {
		return "NoteCraft";
	}
	getIcon() {
		return "book-open";
	}

	async onOpen() {
		const root = this.contentEl;
		root.empty();
		root.addClass("notecraft-app");
		const status = root.createDiv({ cls: "notecraft-app-status", text: "Starting NoteCraft…" });
		try {
			const bundle = await loadApp(this.plugin, (text) => status.setText(text));
			const hook = playgroundFiles(ROOT, this.plugin.app.vault.adapter, (m) => new Notice(`NoteCraft: ${m}`, 6000));
			(window as unknown as Record<string, unknown>)[HOOK_NAME] = hook;
			this.urls = makeFrameUrls(bundle, PREAMBLE);
			const frame = root.createEl("iframe", {
				cls: "notecraft-app-frame",
				attr: { title: "NoteCraft", allow: "clipboard-read; clipboard-write; fullscreen" },
			});
			window.addEventListener("message", (event) => {
				const data = event.data as { type?: string; error?: string } | null;
				if (event.source === frame.contentWindow && data?.type === "notecraft:failed") {
					status.setText(`NoteCraft couldn't start: ${data.error ?? "unknown error"}`);
					frame.addClass("notecraft-hidden");
				}
			});
			frame.src = this.urls.page;
			status.remove();
		} catch (e) {
			status.setText(`NoteCraft couldn't start: ${String((e as Error)?.message ?? e)}`);
		}
	}

	async onClose() {
		delete (window as unknown as Record<string, unknown>)[HOOK_NAME];
		if (this.urls) revokeFrameUrls(this.urls);
		this.urls = null;
	}
}
