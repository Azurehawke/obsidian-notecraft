// Runs NoteCraft's web app in an iframe on the host page's own origin.
//
// The app's files become blob: URLs, which belong to the page that made them, so the iframe, its
// scripts and the .wasm all share Obsidian's origin. Obsidian's content security policy allows
// inline styles but not blob stylesheets, so the page's styles are inline and the boot script is a
// blob. The `preamble` runs before the app starts (it installs the file hook the app reads at start).
//
// No Obsidian APIs here.

import type { Bundle } from "./bundle";

export interface FrameUrls {
	/** The iframe's page. */
	page: string;
	/** Every blob: URL made for this bundle, to revoke when it's no longer used. */
	all: string[];
}

const TYPES: Record<string, string> = {
	js: "text/javascript",
	mjs: "text/javascript",
	wasm: "application/wasm",
	css: "text/css",
	html: "text/html",
	json: "application/json",
	svg: "image/svg+xml",
	png: "image/png",
	ico: "image/x-icon",
	ttf: "font/ttf",
	otf: "font/otf",
	woff: "font/woff",
	woff2: "font/woff2",
};

function typeOf(path: string): string {
	const ext = path.split(".").pop()?.toLowerCase() ?? "";
	return TYPES[ext] ?? "application/octet-stream";
}

/** Resolves `spec` (a relative import such as "./snippets/x/inline0.js") against the file `from`. */
function resolve(from: string, spec: string): string {
	const parts = from.split("/").slice(0, -1);
	for (const p of spec.split("/")) {
		if (p === "." || p === "") continue;
		if (p === "..") parts.pop();
		else parts.push(p);
	}
	return parts.join("/");
}

/**
 * Blob URLs for the bundle's files, with the JavaScript modules' relative imports rewritten to
 * point at the other files' blob URLs (wasm-bindgen's glue imports its `snippets/` this way).
 */
export function makeFrameUrls(bundle: Bundle, preamble: string): FrameUrls {
	const all: string[] = [];
	const urls = new Map<string, string>();
	const decoder = new TextDecoder();
	const blob = (data: BlobPart, type: string) => {
		const url = URL.createObjectURL(new Blob([data], { type }));
		all.push(url);
		return url;
	};
	const isModule = (p: string) => /\.m?js$/i.test(p);

	const urlFor = (path: string, seen: Set<string>): string => {
		const done = urls.get(path);
		if (done) return done;
		const data = bundle.files.get(path);
		if (!data) throw new Error(`NoteCraft app bundle has no ${path}`);
		let url: string;
		if (isModule(path) && !seen.has(path)) {
			seen.add(path);
			const source = decoder.decode(data).replace(
				/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']+)\2/g,
				(match, lead: string, quote: string, spec: string) => {
					const target = resolve(path, spec);
					return bundle.files.has(target) ? `${lead}${quote}${urlFor(target, seen)}${quote}` : match;
				},
			);
			url = blob(source, "text/javascript");
		} else {
			url = blob(data as BlobPart, typeOf(path));
		}
		urls.set(path, url);
		return url;
	};
	for (const p of bundle.files.keys()) if (isModule(p)) urlFor(p, new Set());

	const js = urlFor(bundle.header.entry.js, new Set());
	const wasm = urlFor(bundle.header.entry.wasm, new Set());

	const boot = blob(
		`${preamble}\n` +
			`import(${JSON.stringify(js)})\n` +
			`  .then((glue) => glue.default({ module_or_path: ${JSON.stringify(wasm)} }))\n` +
			`  .catch((e) => parent.postMessage({ type: "notecraft:failed", error: String((e && e.message) || e) }, location.origin));\n`,
		"text/javascript",
	);
	// Same elements the app looks up (apps/notecraft-web in NoteCraft's web build).
	const css = bundle.header.css.replace(/<\/style/gi, "<\\/style");
	const page = blob(
		`<!doctype html>\n<html lang="en"><head><meta charset="utf-8">` +
			`<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">` +
			`<title>NoteCraft</title><style>${css}</style></head>` +
			`<body><canvas id="notecraft_canvas" aria-describedby="notecraft_storage_notice"></canvas>` +
			`<p id="notecraft_storage_notice" class="notecraft_sr_only" role="status" aria-live="polite"></p>` +
			`<div id="notecraft_loading">Loading NoteCraft&hellip;</div>` +
			`<script type="module" src="${boot}"></script></body></html>`,
		"text/html",
	);
	return { page, all };
}

export function revokeFrameUrls(urls: FrameUrls) {
	for (const u of urls.all) URL.revokeObjectURL(u);
}
