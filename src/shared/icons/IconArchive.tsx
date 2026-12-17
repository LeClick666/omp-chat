export function IconArchive({ crossed = false }: { crossed?: boolean }) {
    return (
        <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"
            fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            {crossed ? <>
                <path d="M3 3l18 18M3 6v1.5a1 1 0 0 0 1 1h4.5M9 4h11a1 1 0 0 1 1 1v2.5a1 1 0 0 1-1 1h-6.5" />
                <path d="M4.5 8.5V18a2 2 0 0 0 2 2H17M19.5 8.5V15M9.5 12.5h3" />
            </> : <>
                <rect x="3" y="4" width="18" height="4.5" rx="1" />
                <path d="M4.5 8.5V18a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5M9.5 12.5h5" />
            </>}
        </svg>
    );
}
