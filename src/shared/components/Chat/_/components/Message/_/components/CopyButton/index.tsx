import { useEffect, useState } from 'preact/hooks';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import { IconCopy } from '@/shared/icons/IconCopy';

interface CopyButtonProps {
    text: string;
    label: string;
    className: string;
}

export function CopyButton({ text, label, className }: CopyButtonProps) {
    const [status, setStatus] = useState('');
    useEffect(() => {
        if (!status) return;
        const timer = setTimeout(() => setStatus(''), 2000);
        return () => clearTimeout(timer);
    }, [status]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setStatus('Скопировано');
        } catch {
            setStatus('Не удалось скопировать');
        }
    };

    return (
        <button type="button" className={className} onClick={copy} aria-label={status || label} title={status || label}>
            {status === 'Скопировано' ? <IconSuccess /> : <IconCopy />}
        </button>
    );
}
