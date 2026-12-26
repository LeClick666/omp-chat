import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ChatTitle } from '@/shared/components/ChatTitle';
import { IconClose } from '@/shared/icons/IconClose';
import { IconMessages } from '@/shared/icons/IconMessages';
import { IconPencil } from '@/shared/icons/IconPencil';
import { splitChatTitle, titleOverride, type ChatTitleOverride } from '@/shared/utils/chatTitle';
import styles from './ChatEditor.module.scss';

const icons = [
    '🚀', '⚡', '🔥', '⭐', '🎯', '💡', '🧠', '🛠️',
    '💻', '🤖', '🐞', '🧩', '📦', '🔐', '🧪', '🔍',
    '📁', '📚', '📝', '📊', '💼', '💎', '🏆', '✅',
    '🎨', '📸', '🎧', '🎮', '🌍', '🌱', '🐈', '❤️',
];

type EditorProps = {
    chat: { title: string; originalTitle: string };
    save: (changes: ChatTitleOverride | null) => boolean;
};

function ChatForm({ chat, save, anchor, panel }: EditorProps & { anchor: HTMLButtonElement; panel: HTMLDivElement }) {
    const input = useRef<HTMLInputElement>(null);
    const [initial] = useState(() => splitChatTitle(chat.title));
    const [name, setName] = useState(initial.name);
    const [icon, setIcon] = useState(initial.icon);
    const [failed, setFailed] = useState(false);
    const customized = chat.title !== chat.originalTitle;
    const changed = icon !== initial.icon || name.trim() !== initial.name;

    useLayoutEffect(() => {
        const viewport = window.visualViewport;
        const position = () => {
            const rect = anchor.getBoundingClientRect();
            const height = viewport?.height ?? innerHeight;
            const top = viewport?.offsetTop ?? 0;
            panel.style.maxHeight = `${height - 24}px`;
            const above = rect.top - panel.offsetHeight - 8;
            const flip = rect.bottom + panel.offsetHeight + 20 > top + height && above >= top + 12;
            const y = flip ? above : rect.bottom + 8;
            panel.toggleAttribute('data-above', flip);
            panel.style.top = `${Math.max(top + 12, Math.min(y, top + height - panel.offsetHeight - 12))}px`;
            panel.style.left = `${Math.max(12, Math.min(rect.left + rect.width / 2 - panel.offsetWidth / 2, innerWidth - panel.offsetWidth - 12))}px`;
        };
        position();
        input.current!.focus({ preventScroll: true });
        input.current!.select();
        const resize = new ResizeObserver(position);
        resize.observe(panel);
        // Top-layer popovers outlive the sidebar sliding off screen or a row scrolling away.
        const visibility = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) panel.hidePopover();
        });
        visibility.observe(anchor);
        window.addEventListener('scroll', position, true);
        window.addEventListener('resize', position);
        viewport?.addEventListener('resize', position);
        viewport?.addEventListener('scroll', position);
        return () => {
            resize.disconnect();
            visibility.disconnect();
            window.removeEventListener('scroll', position, true);
            window.removeEventListener('resize', position);
            viewport?.removeEventListener('resize', position);
            viewport?.removeEventListener('scroll', position);
        };
    }, [anchor, panel]);

    const close = () => panel.hidePopover();
    const commit = (changes: ChatTitleOverride | null) => {
        if (save(changes)) close();
        else setFailed(true);
    };
    return <form className={styles.form} onSubmit={event => {
        event.preventDefault();
        if (name.trim() && changed) commit(titleOverride(chat.originalTitle, icon, name));
    }}>
        <header>
            <div><h2>Редактировать чат</h2><p>Только в этом браузере</p></div>
            <button type="button" className={styles.close} aria-label="Закрыть без сохранения" onClick={close}>
                <IconClose size={18} fill="currentColor" />
            </button>
        </header>
        <label className={styles.name}>
            {icon ? <ChatTitle title={icon} /> : <IconMessages color="var(--text-second-color)" />}
            <input ref={input} value={name} onInput={event => setName(event.currentTarget.value)}
                aria-label="Название чата" placeholder="Название чата" autoComplete="off" />
        </label>
        <section aria-label="Значок чата">
            <div className={styles.caption}>
                <strong>Значок</strong>
                <button type="button" disabled={!icon} onClick={() => setIcon('')}>Без значка</button>
            </div>
            <div className={styles.icons}>
                {icons.map(item => <button key={item} type="button" aria-pressed={icon === item}
                    aria-label={`Значок ${item}`} onClick={() => setIcon(icon === item ? '' : item)}>
                    <ChatTitle title={item} />
                </button>)}
            </div>
        </section>
        {failed && <p role="alert">Не удалось сохранить. Проверьте доступ к хранилищу браузера.</p>}
        <footer>
            {customized ? <button type="button" title="Вернуть исходное название и значок" onClick={() => commit(null)}>Сбросить</button>
                : <button type="button" onClick={close}>Отмена</button>}
            <button type="submit" disabled={!name.trim() || !changed}>Сохранить</button>
        </footer>
    </form>;
}

export function ChatEditButton({ chat, save, className }: EditorProps & { className: string }) {
    const id = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    return <>
        <button ref={trigger} className={className} type="button" popovertarget={id} aria-haspopup="dialog"
            aria-expanded={open} title="Редактировать чат" aria-label={`Редактировать чат: ${chat.title}`}>
            <IconPencil size={19} />
        </button>
        <div ref={panel} id={id} role="dialog" aria-label="Редактировать чат" className={styles.panel}
            popover="auto" data-swipe-ignore="true" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
            {open && <ChatForm chat={chat} save={save} anchor={trigger.current!} panel={panel.current!} />}
        </div>
    </>;
}
