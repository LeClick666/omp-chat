import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { errorText } from '@/shared/services/omp';
import { answerAsk, useAskStore, type AskRequest } from '@/shared/store/ask.store';
import { useChatPanelStore } from '@/shared/store/chatContext';
import { mountFields } from './fields';
import styles from './AskPanel.module.scss';

function Question({ session, request }: { session: string; request: AskRequest }) {
    const body = useRef<HTMLDivElement>(null);
    const read = useRef<() => unknown>(null);
    const sending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [open, setOpen] = useState(true);
    useLayoutEffect(() => {
        read.current = mountFields(body.current!, request);
    }, [request]);

    async function respond(cancel = false) {
        if (sending.current) return;
        sending.current = true;
        setBusy(true);
        setError('');
        try {
            await answerAsk(session, request, cancel ? undefined : read.current!());
        } catch (reason) {
            setError(errorText(reason));
            setBusy(false);
            sending.current = false;
        }
    }

    return <form className={styles.panel} autoComplete="off" aria-label="Вопрос агента" aria-busy={busy}
        onSubmit={event => { event.preventDefault(); void respond(); }}>
        <button type="button" className={styles.header} aria-expanded={open} onClick={() => setOpen(!open)}>
            <span aria-hidden="true">?</span><strong aria-live="polite">Вопрос агента</strong><IconChevronDown />
        </button>
        <div className={styles.fields} ref={body} hidden={!open} />
        {open && <footer>
            {error && <span role="alert">{error}</span>}
            <button type="button" disabled={busy} onClick={() => void respond(true)}>Отменить</button>
            <button type="submit" disabled={busy}>{busy ? 'Отправка…' : 'Ответить'}</button>
        </footer>}
    </form>;
}

export function AskPanel() {
    const session = useChatPanelStore(state => state.chatId);
    const request = useAskStore(state => session ? state.get(session)?.[0]?.request : undefined);
    return session && request ? <Question key={`${session}:${request.id}`} session={session} request={request} /> : null;
}
