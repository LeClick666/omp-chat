// Keep balanced brackets in paths (e.g. Wikipedia) and IPv6 hosts, but leave
// the surrounding prose and its punctuation outside the clickable text.
function linkEnd(text: string, start: number) {
    let round = 0, square = 0, curly = 0;
    let end = start;
    for (; end < text.length; end++) {
        const char = text[end];
        if (/[\s<>"'`«»“”„‘’\\\u0000-\u001f]/u.test(char)) break;
        if (char === '(') round++;
        if (char === '[') square++;
        if (char === '{') curly++;
        if (char === ')' && --round < 0) break;
        if (char === ']' && --square < 0) break;
        if (char === '}' && --curly < 0) break;
    }
    while (end > start && '.,;:!?…'.includes(text[end - 1])) end--;
    return end;
}

export function* linksIn(text: string): Iterable<{ index: number; text: string; href: string }> {
    const candidates = /(?<![\p{L}\p{N}_@./\\-])(?:https?:\/\/|www\.)/giu;
    let match;
    while ((match = candidates.exec(text))) {
        const end = linkEnd(text, candidates.lastIndex);
        if (end === candidates.lastIndex) continue;
        candidates.lastIndex = end;
        const label = text.slice(match.index, end);
        const bare = /^www\./i.test(label);
        const href = bare ? `https://${label}` : label;
        let url: URL;
        try { url = new URL(href); }
        catch { continue; }
        if (url.username || url.password || (bare && !url.hostname.startsWith('www.'))) continue;
        yield { index: match.index, text: label, href: url.href };
    }
}
