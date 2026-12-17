export function IconClose({ fill = 'var(--text-color)', size = 24 }: { fill?: string, size?: number }) {
	return (
		// <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none"><path fill="#000" d="M2.295 13.705a1.008 1.008 0 0 1 0-1.427l9.983-9.983a1.008 1.008 0 1 1 1.427 1.427l-9.983 9.983a1.008 1.008 0 0 1-1.427 0Z"/><path fill="#000" d="M13.705 13.705a1.008 1.008 0 0 0 0-1.427L3.722 2.295a1.008 1.008 0 1 0-1.427 1.427l9.983 9.983a1.008 1.008 0 0 0 1.427 0Z"/></svg>
		<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none"><path fill={fill} fill-rule="evenodd" d="m13.414 12 5.293-5.293a.999.999 0 1 0-1.414-1.414L12 10.586 6.707 5.293a.999.999 0 1 0-1.414 1.414L10.586 12l-5.293 5.293a.999.999 0 1 0 1.414 1.414L12 13.414l5.293 5.293a.997.997 0 0 0 1.414 0 .999.999 0 0 0 0-1.414L13.414 12Z" clip-rule="evenodd"/></svg>
	);
}