/**
 * Turns a path the app sent (relative to the notebook root) into a vault path, or null when it
 * could leave the root. Refused: absolute paths, "..", empty segments, backslashes, drive letters, NUL.
 */
export function resolveInside(root: string, rel: string): string | null {
	if (rel === "" || rel.startsWith("/") || rel.includes("\\") || rel.includes("\0") || rel.includes(":")) {
		return null;
	}
	const parts = rel.split("/");
	if (parts.some((p) => p === "" || p === "." || p === "..")) return null;
	return root ? `${root}/${parts.join("/")}` : parts.join("/");
}
