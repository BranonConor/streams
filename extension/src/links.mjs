// Card text may contain Markdown-style links: [plain words](https://...).
// The panel shows only the words, so length limits count only the words too.

export const LINK_PATTERN = /\[([^\[\]\n]{1,80})\]\((https?:\/\/[^\s()]{1,2000})\)/g;

/** The text a person actually sees on the card, with links reduced to their words. */
export function visibleText(text) {
    return text.replace(LINK_PATTERN, "$1");
}

/** A normalized http(s) URL, or null for anything else (javascript:, file:, etc.). */
export function safeUrl(value) {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
        return null;
    }
}
