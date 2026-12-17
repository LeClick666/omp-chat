import { useEffect } from 'preact/hooks';
import { useUIStore } from '../store/ui.store';

interface SwipeGestureOptions {
    minSwipeDistance?: number;
    maxSwipeTime?: number;
    edgeThreshold?: number;
}

export function useSwipeGesture(options: SwipeGestureOptions = {}) {
    const {
        minSwipeDistance = 80,
        maxSwipeTime = 300,
        edgeThreshold = 50, // Percentage of screen width (0-100)
    } = options;

    useEffect(() => {
        let touchStartX = 0;
        let touchStartY = 0;
        let touchStartTime = 0;
        let isSwiping = false;
        let isFromEdge = false;
        let swipeDecided = false;
        let isOnIgnoredElement = false;

        const handleTouchStart = (e: TouchEvent) => {
            // Ignore swipe handling if touch starts within elements marked to be ignored
            const target = e.target as Element | null;
            isOnIgnoredElement = !!(target && target.closest && target.closest('[data-swipe-ignore="true"]'));
            if (isOnIgnoredElement) {
                // Do not initialize swipe tracking when starting on ignored areas
                touchStartX = 0;
                touchStartY = 0;
                isSwiping = false;
                swipeDecided = false;
                isFromEdge = false;
                return;
            }

            const touch = e.touches[0];
            touchStartX = touch.clientX;
            touchStartY = touch.clientY;
            touchStartTime = Date.now();
            isSwiping = false;
            swipeDecided = false;

            // Calculate threshold as percentage of screen width
            const threshold = (window.innerWidth * edgeThreshold) / 100;
            
            // Check if touch started within threshold from left edge
            isFromEdge = touch.clientX <= threshold;
        };

        const handleTouchMove = (e: TouchEvent) => {
            if (isOnIgnoredElement) return;
            if (!touchStartX || swipeDecided) return;

            const touch = e.touches[0];
            const deltaX = touch.clientX - touchStartX;
            const deltaY = touch.clientY - touchStartY;

            // Determine if it's a horizontal or vertical swipe (only once)
            if (!swipeDecided && (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10)) {
                isSwiping = Math.abs(deltaX) > Math.abs(deltaY);
                swipeDecided = true;
            }

            // If swiping horizontally and started from edge or sidebar is visible
            const isSidebarVisible = useUIStore.getState().isSidebarVisible;
            
            if (isSwiping) {
                // Prevent default scroll when swiping from edge to open sidebar
                // or when closing the sidebar
                if ((isFromEdge && deltaX > 0) || (isSidebarVisible && deltaX < 0)) {
                    if (e.cancelable) {
                        e.preventDefault();
                    }
                }
            }
        };

        const handleTouchEnd = (e: TouchEvent) => {
            if (isOnIgnoredElement) {
                // Reset ignore flag after interaction
                isOnIgnoredElement = false;
                return;
            }
            if (!touchStartX) {
                touchStartX = 0;
                touchStartY = 0;
                isSwiping = false;
                swipeDecided = false;
                return;
            }

            // Only process if horizontal swipe was detected
            if (!isSwiping) {
                touchStartX = 0;
                touchStartY = 0;
                isSwiping = false;
                swipeDecided = false;
                isFromEdge = false;
                return;
            }

            // Check if text is selected - if so, don't trigger swipe
            const selection = window.getSelection();
            if (selection && selection.toString().length > 0) {
                touchStartX = 0;
                touchStartY = 0;
                isSwiping = false;
                swipeDecided = false;
                isFromEdge = false;
                return;
            }

            const touch = e.changedTouches[0];
            const deltaX = touch.clientX - touchStartX;
            const deltaY = touch.clientY - touchStartY;
            const deltaTime = Date.now() - touchStartTime;

            // Check if it's a valid horizontal swipe
            const isHorizontalSwipe = Math.abs(deltaX) > Math.abs(deltaY);
            const isFastEnough = deltaTime < maxSwipeTime;
            const isLongEnough = Math.abs(deltaX) > minSwipeDistance;

            if (isHorizontalSwipe && (isFastEnough || isLongEnough)) {
                const { isSidebarVisible, setSidebarVisible, isMobile } = useUIStore.getState();

                // Only handle swipe on mobile or tablet
                if (!isMobile && window.innerWidth >= 1024) {
                    touchStartX = 0;
                    touchStartY = 0;
                    isSwiping = false;
                    swipeDecided = false;
                    isFromEdge = false;
                    return;
                }

                // Swipe right from edge - open sidebar
                if (deltaX > 0 && isFromEdge && !isSidebarVisible) {
                    setSidebarVisible(true, false);
                }
                // Swipe left - close sidebar
                else if (deltaX < 0 && isSidebarVisible) {
                    setSidebarVisible(false, false);
                }
            }

            touchStartX = 0;
            touchStartY = 0;
            isSwiping = false;
            swipeDecided = false;
            isFromEdge = false;
        };

        const handleTouchCancel = () => {
            // Reset all state if touch is cancelled
            touchStartX = 0;
            touchStartY = 0;
            isSwiping = false;
            swipeDecided = false;
            isFromEdge = false;
            isOnIgnoredElement = false;
        };

        // Add listeners with passive: false to allow preventDefault
        document.addEventListener('touchstart', handleTouchStart, { passive: true });
        document.addEventListener('touchmove', handleTouchMove, { passive: false });
        document.addEventListener('touchend', handleTouchEnd, { passive: true });
        document.addEventListener('touchcancel', handleTouchCancel, { passive: true });

        return () => {
            document.removeEventListener('touchstart', handleTouchStart);
            document.removeEventListener('touchmove', handleTouchMove);
            document.removeEventListener('touchend', handleTouchEnd);
            document.removeEventListener('touchcancel', handleTouchCancel);
        };
    }, [minSwipeDistance, maxSwipeTime, edgeThreshold]);
}

