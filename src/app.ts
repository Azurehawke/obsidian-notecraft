// Loads NoteCraft's web app for the Obsidian view.
//
// The app bundle is a GitHub release asset of this plugin's repository. It's downloaded once,
// checked against a SHA-256 built into the plugin, and kept in the plugin folder; Syncthing carries
// that file to other devices, which then find it in place.

import { normalizePath, requestUrl, type Plugin } from "obsidian";
import { parseBundle, type Bundle } from "./bundle";

export const APP_REPO = "Azurehawke/obsidian-notecraft";
/** The release that holds the bundle, and the bundle's SHA-256 (from pack_bundle.py). */
export const APP_RELEASE = "0.1.2";
export const APP_ASSET = "notecraft-web-bundle.bin";
export const APP_SHA256 = "3df1e7a0e97a5a56d9ed243c4878bde1a3abbe8a722ec3c9f0f3aea3fad1bb95";

async function sha256(data: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", data);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadApp(plugin: Plugin, onStatus: (text: string) => void): Promise<Bundle> {
	const adapter = plugin.app.vault.adapter;
	const path = normalizePath(`${plugin.manifest.dir}/notecraft-web.bin`);
	if (await adapter.exists(path)) {
		const cached = await adapter.readBinary(path);
		if ((await sha256(cached)) === APP_SHA256) return parseBundle(cached);
	}
	onStatus("Downloading NoteCraft (one time, about 130 MB)…");
	const url = `https://github.com/${APP_REPO}/releases/download/${APP_RELEASE}/${APP_ASSET}`;
	const res = await requestUrl({ url, method: "GET", throw: false });
	if (res.status !== 200) throw new Error(`the download failed (HTTP ${res.status})`);
	const raw = res.arrayBuffer;
	if ((await sha256(raw)) !== APP_SHA256) throw new Error("the downloaded app failed its checksum");
	await adapter.writeBinary(path, raw);
	return parseBundle(raw);
}
