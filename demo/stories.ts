import { create } from 'zustand';
import type { ChatMessage } from '@/shared/store/streaming.store';
import type { TodoPhase } from '@/shared/services/omp';
import { displayChatTitle, type ChatTitleOverride } from '@/shared/utils/chatTitle';
import dawn from './dawn.webp';
import dusk from './dusk.webp';
import sunset from './sunset.webp';

const mountains = [dawn, dusk, sunset];
const captions = [
    '«Первый свет» — горы ещё в тени, а над долиной уже поднимается бирюзовый туман.',
    '«Сиреневый час» — между закатом и первой звездой. На такой обложке хорошо смотрится белый заголовок.',
    '«До темноты» — тёплая обложка для вечернего плейлиста. Солнце почти скрылось за хребтом.',
];
const css = 'Для трёх обложек подойдёт **CSS Grid**. На узком экране карточки выстроятся в одну колонку.\n\n```css\n.gallery {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));\n  gap: 12px;\n}\n```';
const steps = ['Выбрать обложки', 'Подготовить подписи', 'Собрать порядок показа'];
const plan = '### Выставка «Горизонты»\n\nОткройте серию кадром **«Первый свет»**. В центре разместите **«До темноты»**, а в конце — **«Сиреневый час»**. Так посетитель пройдёт путь от рассвета до первых звёзд.';
export const suggestions = [
    ['Пейзаж', 'Покажи ещё один горный пейзаж.'],
    ['План', 'Составь план выставки из трёх шагов.'],
    ['Код', 'Покажи код для адаптивной галереи.'],
];

let sequence = 0;
function message(role: ChatMessage['role'], text: string, urls: string[] = []): ChatMessage {
    const id = String(++sequence);
    return { id, role, message: text, attachments: urls.map((url, i) => ({ id: `${id}-${i}`, url })) };
}

function reply(prompt: string, index: number) {
    if (/план|задач|шаг|plan|todo/i.test(prompt)) return { text: plan, tasks: true };
    if (/код|в[её]рстк|css|code|grid/i.test(prompt)) return { text: css };
    const slide = index % mountains.length;
    return { text: captions[slide], urls: [mountains[slide]] };
}

export function taskPhases(done: number): TodoPhase[] {
    return [{ name: 'Выставка «Горизонты»', tasks: steps.map((content, i) => ({
        content, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending',
    })) }];
}

type Thread = {
    id: number;
    title: string;
    originalTitle: string;
    messages: ChatMessage[];
    draft: string;
    files: File[];
    busy: boolean;
    progress?: number;
};

function thread(title: string, messages: ChatMessage[] = []): Thread {
    return { id: ++sequence, title, originalTitle: title, messages, draft: '', files: [], busy: false };
}

const examples = [
    thread('Серия «Горизонты»', [
        message('user', 'Нарисуй три горных пейзажа для обложек плейлиста.'),
        message('assistant', '## Серия «Горизонты»\n\nОдин мотив в трёх цветах: утренний туман, сиреневые сумерки и тёплый закат.', mountains),
    ]),
    thread('Палитра для сайта', [
        message('user', 'Какие цвета взять с обложки для сайта?'),
        message('assistant', '### Палитра «Сумерки»\n\n| Цвет | Значение | Где использовать |\n| --- | --- | --- |\n| Черничный | `#191631` | Фон |\n| Сиреневый | `#C2AEFF` | Кнопки |\n| Ванильный | `#FFF2C4` | Заголовок |', [dusk]),
    ]),
    thread('Вёрстка галереи', [message('user', suggestions[2][1]), message('assistant', css)]),
    thread('Подписи к работам', [message('user', 'Придумай подписи к трём иллюстрациям.'), message('assistant', captions.join('\n\n'))]),
];

type Demo = {
    threads: Thread[];
    active: number;
    select: (id?: number) => void;
    rename: (id: number, changes: ChatTitleOverride | null) => boolean;
    edit: (changes: Partial<Pick<Thread, 'draft' | 'files'>>) => void;
    send: (suggestion?: string) => void;
};

// Replies belong to the originating conversation, even if another chat is open by the time they arrive.
export const useDemo = create<Demo>((set, get) => {
    function patch(id: number, changes: Partial<Thread>) {
        set(({ threads }) => ({ threads: threads.map(t => t.id === id ? { ...t, ...changes } : t) }));
    }
    let picture = 0;
    return {
        threads: examples,
        active: examples[0].id,
        select(id) {
            const { threads } = get();
            const existing = id ?? threads.find(t => !t.messages.length)?.id;
            if (existing) return set({ active: existing });
            const empty = thread('Новый чат');
            set({ active: empty.id, threads: [empty, ...threads] });
        },
        rename(id, changes) {
            const { originalTitle } = get().threads.find(t => t.id === id)!;
            patch(id, { title: displayChatTitle(originalTitle, changes) });
            return true;
        },
        edit(changes) { patch(get().active, changes); },
        send(suggestion) {
            const { active, threads } = get();
            const current = threads.find(t => t.id === active)!;
            const text = suggestion ?? current.draft.trim();
            if (current.busy || (!text && !current.files.length)) return;
            const urls = current.files.map(file => URL.createObjectURL(file));
            const messages = [...current.messages, message('user', text, urls)];
            const answer = reply(text, picture);
            if (answer.urls) picture++;
            const next: Thread = {
                ...current, messages, draft: '', files: [], busy: true, progress: answer.tasks ? 0 : undefined,
            };
            if (!current.messages.length) next.originalTitle = next.title = text.slice(0, 60) || 'Изображение';
            set({ threads: [next, ...threads.filter(t => t.id !== active)] });
            if (answer.tasks) {
                for (let i = 1; i < steps.length; i++) window.setTimeout(() => patch(active, { progress: i }), i * 1000);
            }
            window.setTimeout(() => patch(active, {
                messages: [...messages, message('assistant', answer.text, answer.urls)],
                busy: false, progress: answer.tasks ? steps.length : undefined,
            }), answer.tasks ? steps.length * 1000 : 850);
        },
    };
});
