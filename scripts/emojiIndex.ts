import { readFileSync } from 'node:fs';

// Ship just the glyph coordinates, not the full emoji catalogue.
type Glyph = { unified: string; non_qualified?: string; sheet_x: number; sheet_y: number; has_img_apple: boolean };
export function emojiIndex() {
  const data: (Glyph & { skin_variations?: Record<string, Glyph> })[] = JSON.parse(
    readFileSync(new URL('../node_modules/emoji-datasource-apple/emoji.json', import.meta.url), 'utf8'),
  );
  const points: Record<string, [number, number]> = {};
  let size = 0;
  function add(glyph: Glyph) {
    const { sheet_x: x, sheet_y: y } = glyph;
    size = Math.max(size, x + 1, y + 1);
    if (!glyph.has_img_apple) return;
    for (const sequence of [glyph.unified, glyph.non_qualified]) {
      if (sequence) points[String.fromCodePoint(...sequence.split('-').map(code => parseInt(code, 16)))] = [x, y];
    }
  }
  for (const glyph of data) {
    add(glyph);
    if (glyph.skin_variations) Object.values(glyph.skin_variations).forEach(add);
  }
  return { size, points };
}
