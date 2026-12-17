export function throttle<T extends (...args: any[]) => any>(
    func: T,
    delay: number
): (...args: Parameters<T>) => void {
    let lastCall = 0;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    
    return (...args: Parameters<T>) => {
        const now = Date.now();
        
        if (now - lastCall >= delay) {
            func(...args);
            lastCall = now;
        } else {
            // Откладываем выполнение
            if (timeout) clearTimeout(timeout);
            
            timeout = setTimeout(() => {
                func(...args);
                lastCall = Date.now();
            }, delay - (now - lastCall));
        }
    };
}