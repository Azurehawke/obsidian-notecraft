import { Notice, Plugin, SuggestModal, ItemView, App } from "obsidian";
import { NoteCraftAppView, APP_VIEW, ROOT } from "./view";

const PAGE_VIEW = "notecraft-page";

interface PageRef {
	path: string; // vault-relative folder of the page
	label: string; // notebook / section / page path shown to the user
}

/** Finds every page: a folder holding an index.html (folder format draft 1). */
async function findPages(app: App, root: string): Promise<PageRef[]> {
	const out: PageRef[] = [];
	const walk = async (dir: string, label: string) => {
		const listing = await app.vault.adapter.list(dir);
		if (listing.files.includes(`${dir}/index.html`)) {
			out.push({ path: dir, label });
		}
		for (const sub of listing.folders) {
			const name = sub.split("/").pop() ?? sub;
			if (name.startsWith(".") || name === "assets") continue;
			await walk(sub, label ? `${label} / ${name}` : name);
		}
	};
	if (await app.vault.adapter.exists(root)) {
		await walk(root, "");
	}
	return out;
}

class PagePicker extends SuggestModal<PageRef> {
	constructor(app: App, private pages: PageRef[], private onPick: (p: PageRef) => void) {
		super(app);
		this.setPlaceholder("Open a NoteCraft page");
	}
	getSuggestions(query: string): PageRef[] {
		const q = query.toLowerCase();
		return this.pages.filter((p) => p.label.toLowerCase().includes(q));
	}
	renderSuggestion(page: PageRef, el: HTMLElement) {
		el.setText(page.label || page.path);
	}
	onChooseSuggestion(page: PageRef) {
		this.onPick(page);
	}
}

/** Shows a page's HTML source for editing, with a sandboxed live preview beside it. */
class PageView extends ItemView {
	private folder = "";
	private source: HTMLTextAreaElement | null = null;
	private preview: HTMLIFrameElement | null = null;
	private dirty = false;

	getViewType() {
		return PAGE_VIEW;
	}
	getDisplayText() {
		return this.folder ? this.folder.split("/").pop() ?? "NoteCraft" : "NoteCraft";
	}
	getIcon() {
		return "file-text";
	}

	async openPage(folder: string) {
		this.folder = folder;
		const html = await this.app.vault.adapter.read(`${folder}/index.html`);
		this.render(html);
		this.leaf.setViewState({ type: PAGE_VIEW, active: true });
	}

	private render(html: string) {
		const root = this.contentEl;
		root.empty();
		root.addClass("notecraft-page");

		const bar = root.createDiv({ cls: "notecraft-bar" });
		bar.createSpan({ text: this.folder });
		const save = bar.createEl("button", { text: "Save" });
		save.onclick = () => this.save();

		const panes = root.createDiv({ cls: "notecraft-panes" });
		this.source = panes.createEl("textarea", { cls: "notecraft-source" });
		this.source.value = html;
		this.source.oninput = () => {
			this.dirty = true;
			this.updatePreview();
		};
		this.preview = panes.createEl("iframe", { cls: "notecraft-preview" });
		this.preview.setAttribute("sandbox", "");
		this.updatePreview();
	}

	private updatePreview() {
		if (this.preview && this.source) this.preview.srcdoc = this.source.value;
	}

	async save() {
		if (!this.source) return;
		await this.app.vault.adapter.write(`${this.folder}/index.html`, this.source.value);
		this.dirty = false;
		new Notice("NoteCraft: page saved");
	}

	async onClose() {
		if (this.dirty) await this.save();
	}
}

export default class NoteCraftPlugin extends Plugin {
	async onload() {
		this.registerView(APP_VIEW, (leaf) => new NoteCraftAppView(leaf, this));
		this.registerView(PAGE_VIEW, (leaf) => new PageView(leaf));

		this.addRibbonIcon("book-open", "Open NoteCraft", () => this.openApp());

		this.addCommand({
			id: "open-notecraft-app",
			name: "Open NoteCraft",
			callback: () => this.openApp(),
		});

		this.addCommand({
			id: "open-notecraft-page",
			name: "Open a NoteCraft page (source view)",
			callback: async () => {
				const pages = await findPages(this.app, ROOT);
				if (pages.length === 0) {
					new Notice(`NoteCraft: no pages found under "${ROOT}"`);
					return;
				}
				new PagePicker(this.app, pages, async (page) => {
					const leaf = this.app.workspace.getLeaf(true);
					await leaf.setViewState({ type: PAGE_VIEW, active: true });
					const view = leaf.view;
					if (view instanceof PageView) await view.openPage(page.path);
				}).open();
			},
		});
	}

	async openApp() {
		const leaf = this.app.workspace.getLeaf(true);
		await leaf.setViewState({ type: APP_VIEW, active: true });
	}

	onunload() {}
}
