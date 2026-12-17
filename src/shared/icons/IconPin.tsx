export function IconPin({ pinned }: { pinned: boolean }) {
    return (
        <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"
            stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">
            <g transform="rotate(42 12 12)">
                <path d="M7 3h10v2l-1.5 1.5v4l3 3V15h-13v-1.5l3-3v-4L7 5Z" fill={pinned ? 'currentColor' : 'none'} />
                <path d="M12 15v6.5" />
            </g>
        </svg>
    );
}
