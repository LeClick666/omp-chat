export const IconCamera = ({color = 'var(--text-color)', size = 20}: {color?: string, size?: number}) => {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} fill="none"><path fill={color} fill-rule="evenodd" d="M17.64 6.467c-.555-.545-1.557-.624-2.233-.178l-1.087.718a.68.68 0 0 0-.318.62l.002.083v4.58c0 .03 0 .06-.003.088a.681.681 0 0 0 .318.619l1.076.714c.28.187.637.289 1.005.289.873 0 1.587-.574 1.59-1.28L18 7.283c0-.297-.126-.587-.36-.816Z" clip-rule="evenodd"/><path fill={color} d="M9.333 4H5.667C3.642 4 2 5.612 2 7.6v4.8C2 14.388 3.642 16 5.667 16h3.666C11.358 16 13 14.388 13 12.4V7.6C13 5.612 11.358 4 9.333 4Z"/></svg>
    )
};