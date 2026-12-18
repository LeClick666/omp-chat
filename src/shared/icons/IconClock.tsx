export function IconClock({ className }: { className?: string } = {}) {
    return (
        <svg className={className} width="12" height="12" viewBox="0 0 16 16" fill="none"
            aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.25" />
            <path d="M8 4.5V8l2.25 1.5" stroke="currentColor" stroke-width="1.25"
                stroke-linecap="round" stroke-linejoin="round" />
        </svg>
    );
}
