export const titleGraphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' });

// Missing fields follow OMP's title. An empty icon explicitly hides its leading emoji.
export type ChatTitleOverride = { icon?: string; name?: string };

export function splitChatTitle(title: string) {
    const first = titleGraphemes.segment(title).containing(0)?.segment;
    if (!first || !/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u20E3]/u.test(first)) {
        return { icon: '', name: title };
    }
    return { icon: first, name: title.slice(first.length).trimStart() };
}

export function titleOverride(original: string, icon: string, name: string): ChatTitleOverride | null {
    const source = splitChatTitle(original);
    const changes: ChatTitleOverride = {};
    if (icon !== source.icon) changes.icon = icon;
    if (name.trim() !== source.name) changes.name = name.trim();
    return changes.name === undefined && changes.icon === undefined ? null : changes;
}

export function displayChatTitle(original: string, changes?: ChatTitleOverride | null) {
    if (!changes) return original;
    const source = splitChatTitle(original);
    const icon = changes.icon ?? source.icon;
    const name = changes.name ?? source.name;
    return icon && name ? `${icon} ${name}` : icon || name || original;
}
