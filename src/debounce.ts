/**
 * Saves each key once its value has stopped changing for `delayMs`. `flush` saves everything
 * pending right away (used when a page or the tab closes).
 */
export class Autosaver<V> {
	private pending = new Map<string, { value: V; timer: ReturnType<typeof setTimeout> }>();

	constructor(
		private delayMs: number,
		private save: (key: string, value: V) => Promise<void>,
	) {}

	schedule(key: string, value: V) {
		const old = this.pending.get(key);
		if (old) clearTimeout(old.timer);
		const timer = setTimeout(() => void this.run(key), this.delayMs);
		this.pending.set(key, { value, timer });
	}

	async flush() {
		for (const key of [...this.pending.keys()]) await this.run(key);
	}

	private async run(key: string) {
		const entry = this.pending.get(key);
		if (!entry) return;
		clearTimeout(entry.timer);
		this.pending.delete(key);
		await this.save(key, entry.value);
	}
}
