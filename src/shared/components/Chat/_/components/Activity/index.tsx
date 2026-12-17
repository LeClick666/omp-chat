import { memo } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { LiveReply, ToolStep } from '@/shared/store/streaming.store';
import { todoTool } from '@/shared/store/taskPlan';
import styles from './Activity.module.scss';

const labels = {
    loading: 'Загрузка чата', thinking: 'Думает', answering: 'Пишет ответ', waiting: 'Ожидает вашего ответа',
    compacting: 'Сжимает контекст', working: 'Работает', parallel: 'Выполняет действия', planning: 'Обновляет план',
    reading: 'Читает', searching: 'Ищет в проекте', browsing: 'Ищет в интернете',
    coding: 'Пишет код', executing: 'Выполняет код', command: 'Готовит команду', terminal: 'Выполняет команду в терминале',
};
type Kind = keyof typeof labels;

export function replyActivity(tools: ToolStep[], partial: LiveReply | null): Kind {
    const last = partial?.steps.at(-1);
    let tool = last?.kind === 'tool' && last.status === 'draft' ? last : undefined;
    // Execution can start and even finish before the draft leaves the stream.
    for (const call of tools) {
        if (call.status === 'running') {
            if (tool?.status === 'running') return 'parallel';
            tool = call;
        } else if (call.toolCallId === tool?.toolCallId) {
            tool = undefined;
        }
    }
    if (!tool) return partial?.message ? 'answering' : 'thinking';
    return toolKind(tool.toolName, tool.status === 'draft', tool.args?.op);
}

function toolKind(name: string, draft: boolean, op?: unknown): Kind {
    switch (name.toLowerCase()) {
        case 'read': case 'read_file': return 'reading';
        case 'grep': case 'glob': case 'find': return 'searching';
        case 'web_search': return 'browsing';
        case 'edit': case 'write': case 'edit_file': case 'write_file': case 'apply_patch': return 'coding';
        case 'eval': return draft ? 'coding' : 'executing';
        case 'bash': case 'shell': case 'shell_command': case 'run_terminal_cmd':
            return draft ? 'command' : 'terminal';
        default:
            if (todoTool.test(name)) return op === 'view' ? 'reading' : 'planning';
            return 'working';
    }
}

export function toolActivityLabel(name: string, draft: boolean) {
    return labels[toolKind(name, draft)];
}

const rays = 'M12 2.5v5.8M12 21.5v-5.8M2.5 12h5.8M21.5 12h-5.8';

function Glyph({ kind }: { kind: Kind }) {
    switch (kind) {
        case 'thinking': case 'loading':
            return <g className={styles.bloom} stroke-width="2.8">
                <path d={rays} />
                <g transform="rotate(45 12 12)"><path d={rays} /></g>
            </g>;
        case 'reading':
            return <>
                <rect x="5" y="2.5" width="14" height="19" rx="3" />
                <path d="M9 8h6M9 12h6M9 16h4" opacity=".45" />
                <path className={styles.scan} d="M2 12h20" />
            </>;
        case 'searching': case 'browsing':
            return <g className={styles.lens}>
                <circle cx="10" cy="10" r="6.5" />
                <path d="m15 15 5 5" />
            </g>;
        case 'coding': case 'executing':
            return <g className={styles.code}>
                <path d="m7 6-5 6 5 6" />
                <path d="m14 4-4 16" />
                <path d="m17 6 5 6-5 6" />
            </g>;
        case 'terminal': case 'command':
            return <>
                <rect x="2" y="4" width="20" height="16" rx="3.5" />
                <path d="m6 9 3 3-3 3" />
                <path className={styles.cursor} d="M12 15h4" />
            </>;
        case 'answering': case 'planning':
            return <g stroke-width="2.4">
                <path d="M3 6h18M3 12h14" />
                <path className={styles.line} d="M3 18h11" />
            </g>;
        case 'waiting':
            return <>
                <path d="M7 3.5h10a4.5 4.5 0 0 1 4.5 4.5v5a4.5 4.5 0 0 1-4.5 4.5h-6L5 21v-4a4.5 4.5 0 0 1-2.5-4V8A4.5 4.5 0 0 1 7 3.5Z" />
                <path className={styles.cursor} d="M8 10.5h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.6" />
            </>;
        default:
            return <path className={styles.tiles} stroke-width="5.5" d="M5.5 7h3M17 5.5v3M18.5 17h-3M7 18.5v-3" />;
    }
}

export const Activity = memo(function Activity({ kind }: { kind: Kind }) {
    const [visible, setVisible] = useState(kind);
    const holdUntil = useRef(0);

    // A read may take a single frame. Delay only the idle label, never a new action or a question.
    useLayoutEffect(() => {
        const now = performance.now();
        if (kind === 'thinking' && holdUntil.current > now) {
            const timer = window.setTimeout(() => setVisible(kind), holdUntil.current - now);
            return () => window.clearTimeout(timer);
        }
        holdUntil.current = kind === 'loading' || kind === 'waiting' || kind === 'compacting' || kind === 'answering'
            ? 0 : now + 600;
        setVisible(kind);
    }, [kind]);

    return <div className={styles.activity} role="status" aria-atomic="true">
        <span key={visible} className={styles.phase}>
            <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">
                <Glyph kind={visible} />
            </svg>
            {labels[visible]}…
        </span>
    </div>;
});
