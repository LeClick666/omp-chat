import { memo } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import type { ToolStep } from '@/shared/store/streaming.store';
import { CodeBlock } from '../Message/_/components/CodeBlock';
import { StepText } from '../StepText';
import { Unfold } from '../Unfold';
import styles from './ToolActivity.module.scss';

const statusText = { draft: 'Подготовка', running: 'Выполняется', recorded: 'Вызов', complete: 'Готово', error: 'Ошибка' };
const fieldNames = {
    title: 'Название', path: 'Путь', query: 'Запрос', pattern: 'Шаблон',
    task: 'Задача', op: 'Действие', url: 'Адрес',
};
const fields = Object.keys(fieldNames) as (keyof typeof fieldNames)[];
const labelFields = [...fields, 'command'];
const previewSize = 4000;

function toolLabel(tool: ToolStep) {
    if (tool.toolName === 'bash' && tool.status === 'draft') {
        const command = draftCode(tool);
        if (command) return command.split('\n', 1)[0];
    }
    const args = tool.args;
    if (!args) return;
    if (tool.toolName === 'edit' && typeof args.input === 'string') {
        return /^@@:open (.+)$/m.exec(args.input)?.[1];
    }
    for (const key of labelFields) {
        const value = args[key];
        if (typeof value === 'string' && value) return value.split('\n', 1)[0];
    }
}

// A streaming call may still be an unterminated JSON string. Read only the
// code field; never dump the whole event or the provider's metadata.
function draftCode(tool: ToolStep) {
    const input = tool.partialJson;
    if (!input || tool.status !== 'draft') return;
    if (tool.toolName === 'edit' && input.startsWith('@@:')) return input;
    const match = /"(?:content|input|code|command)"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(input);
    if (!match) return;
    try { return JSON.parse(`"${match[1]}"`) as string; }
    catch { return match[1]; }
}

function codeFor(tool: ToolStep) {
    const args = tool.args;
    const diff = (tool.result ?? tool.partialResult)?.details?.diff;
    if (typeof diff === 'string' && diff) return { text: diff, language: 'diff' };
    const draft = draftCode(tool);
    if (!args && !draft) return;
    if (tool.toolName === 'write') {
        const name = typeof args?.path === 'string' ? args.path : '';
        return { text: draft ?? args?.content, language: /\.(\w+)$/.exec(name)?.[1] ?? 'text' };
    }
    if (tool.toolName === 'edit') return { text: draft ?? args?.input, language: 'edit' };
    if (tool.toolName === 'eval') return { text: draft ?? args?.code, language: args?.language === 'py' ? 'python' : 'js' };
    if (tool.toolName === 'bash' || typeof args?.command === 'string') {
        return { text: draft ?? args?.command, language: 'bash' };
    }
}

function ToolDetails({ tool }: { tool: ToolStep }) {
    const [full, setFull] = useState(false);
    const details = useRef<HTMLElement>(null);
    const follow = useRef(true);
    useLayoutEffect(() => {
        if (tool.status === 'draft' && details.current && follow.current) details.current.scrollTop = details.current.scrollHeight;
    }, [tool.status, tool.partialJson]);
    const params = [];
    for (const field of fields) {
        const value = tool.args?.[field];
        if (typeof value === 'string' && value.trim()) {
            params.push(<div key={field}><dt>{fieldNames[field]}</dt><dd>{value}</dd></div>);
        }
    }
    const content = (tool.result ?? tool.partialResult)?.content;
    const output = typeof content === 'string' ? content : content?.filter(b => b.type === 'text').map(b => b.text).join('\n');
    const code = codeFor(tool);
    const text = typeof code?.text === 'string' ? code.text : '';
    const draft = tool.status === 'draft';
    const shortDraft = draft && text.length > previewSize;
    const truncated = !full && output && output.length > previewSize;
    const visibleOutput = truncated ? `…\n${output.slice(-previewSize)}` : output;
    const outputDiff = output && /^(?:diff --git |--- [^\n]+\n\+\+\+ |@@ -\d+(?:,\d+)? \+\d+)/m.test(output);
    return (
        <section ref={details} className={styles.details} data-scroll-block="true" data-swipe-ignore="true"
            aria-label={`Подробности: ${tool.toolName}`}
            onScroll={event => {
                const el = event.currentTarget;
                follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 16;
            }}>
            {!!params.length && <dl className={styles.params}>{params}</dl>}
            {text && <div className={styles.code}>
                <CodeBlock language={code?.language} text={shortDraft ? `…\n${text.slice(-previewSize)}` : text}
                    isStreaming={draft} truncated={shortDraft} />
            </div>}
            {visibleOutput ? <div>
                <div className={styles.outputTitle}>
                    {tool.status === 'error' ? 'Ошибка' : tool.result ? 'Результат' : 'Текущий вывод'}
                    {truncated && <button type="button" onClick={() => setFull(true)}>Показать полностью</button>}
                </div>
                {outputDiff
                    ? <div className={styles.code}><CodeBlock language="diff" text={visibleOutput} truncated={!!truncated} /></div>
                    : <pre className={styles.outputText}>{visibleOutput}</pre>}
            </div> : !text && <div className={styles.empty}>
                {tool.status === 'running' || tool.status === 'draft' ? 'Ожидание результата…' : 'Нет текстового вывода'}
            </div>}
        </section>
    );
}

export const ToolActivity = memo(function ToolActivity({ tool, expanded, enter }: {
    tool: ToolStep; expanded: boolean; enter: boolean;
}) {
    const [incoming] = useState(enter);
    const [override, setOverride] = useState<boolean>();
    const { status, toolName } = tool;
    const label = toolLabel(tool);
    const writing = status === 'draft' && (toolName === 'write' || toolName === 'edit');
    const open = override ?? (expanded || writing);
    return (
        <div className={`${styles.tool} ${styles[status] ?? ''}`}>
            <button type="button" className={styles.summary} onClick={() => setOverride(!open)} aria-expanded={open}>
                <span className={styles.indicator} aria-hidden="true">{status === 'complete' && <IconSuccess />}</span>
                <span className={styles.description} data-incoming={incoming || undefined}>
                    <span className={styles.name}>{writing ? 'Пишет код' : statusText[status]}: <strong>{toolName}</strong></span>
                    {label && <span className={styles.label} title={label}>
                        <StepText text={label} enter={incoming} />
                    </span>}
                </span>
                <IconChevronDown />
            </button>
            <Unfold open={open}>{() => <ToolDetails tool={tool} />}</Unfold>
        </div>
    );
});
