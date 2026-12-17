import { IconSuccess } from '@/shared/icons/IconSuccess';
import { useUIStore } from '@/shared/store/ui.store';
import styles from './ModalSettingsGeneral.module.scss';

const themes = [
    ['system', 'Системная'], ['light', 'Светлая'], ['dark', 'Тёмная'], ['oled', 'OLED'],
] as const;

function ChatPreview({ theme }: { theme: 'light' | 'dark' | 'oled' }) {
    return (
        <svg className={styles[theme]} viewBox="0 0 144 84" fill="currentColor" aria-hidden="true">
            <path opacity=".055" d="M0 0h36v84H0z" />
            <path opacity=".12" d="M35 0h1v84h-1z" />
            <g opacity=".55">
                <circle cx="9" cy="10" r="1.7" /><circle cx="15" cy="10" r="1.7" /><circle cx="21" cy="10" r="1.7" />
            </g>
            <rect x="5" y="21" width="26" height="10" rx="4" opacity=".12" />
            <path d="M10 26h15m-15 11h11m-11 10h14m-14 10h8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".36" />
            <rect x="82" y="15" width="48" height="13" rx="6.5" opacity=".18" />
            <circle cx="54" cy="40" r="5" opacity=".82" />
            <path d="M66 38h46m-46 6h30" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".4" />
            <rect x="48" y="59" width="82" height="15" rx="7.5" stroke="currentColor" fill="none" opacity=".25" />
            <circle cx="56" cy="66.5" r="2" opacity=".42" />
            <circle cx="122" cy="66.5" r="4.7" />
            <path d="M122 69v-5m-2 2 2-2 2 2" fill="none" stroke="var(--canvas)" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
    );
}

export function ModalSettingsGeneral() {
    const theme = useUIStore(s => s.theme);
    const setTheme = useUIStore(s => s.setTheme);
    return (
        <fieldset>
            <legend>Оформление</legend>
            <div className={styles.themes}>
                {themes.map(([id, name]) => (
                    <label className={styles.option} key={id}>
                        <input type="radio" name="theme" value={id} checked={theme === id} onChange={() => setTheme(id)} />
                        <span className={styles.preview} aria-hidden="true">
                            <ChatPreview theme={id === 'system' ? 'dark' : id} />
                            {id === 'system' && <ChatPreview theme="light" />}
                            {theme === id && <span className={styles.check}><IconSuccess /></span>}
                        </span>
                        {name}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
