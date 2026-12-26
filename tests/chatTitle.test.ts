import { expect, test } from 'bun:test';
import { displayChatTitle, splitChatTitle, titleOverride } from '../src/shared/utils/chatTitle';

test('changing only the icon replaces the whole grapheme and follows the generated name', () => {
    const original = '👩🏽‍💻 Проект';
    const { name } = splitChatTitle(original);
    expect(name).toBe('Проект');
    const changes = titleOverride(original, '🚀', name);
    expect(displayChatTitle(original, changes)).toBe('🚀 Проект');
    expect(displayChatTitle('🧱 Новый стек', changes)).toBe('🚀 Новый стек');
});

test('hiding the original icon survives a refresh, while resetting restores the source', () => {
    const original = '🏳️‍🌈 Дизайн 🎨';
    const changes = titleOverride(original, '', 'Дизайн 🎨');
    expect(displayChatTitle(original, changes)).toBe('Дизайн 🎨');
    const reset = titleOverride(original, '🏳️‍🌈', ' Дизайн 🎨 ');
    expect(reset).toBeNull();
    expect(displayChatTitle('📁 Новый проект', reset)).toBe('📁 Новый проект');
});

test('numbers at the start of a title stay in the name, keycaps and flags are icons', () => {
    expect(splitChatTitle('123 задачи')).toEqual({ icon: '', name: '123 задачи' });
    expect(splitChatTitle('1️⃣ Задача')).toEqual({ icon: '1️⃣', name: 'Задача' });
    expect(splitChatTitle('🇯🇵 Перевод')).toEqual({ icon: '🇯🇵', name: 'Перевод' });
    expect(displayChatTitle('123 задачи', titleOverride('123 задачи', '🛠️', '  Локально  '))).toBe('🛠️ Локально');
});
