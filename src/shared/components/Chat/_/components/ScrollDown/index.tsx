import styles from './ScrollDown.module.scss';
import { useEffect, useRef, useState, useCallback } from 'preact/hooks';
import { IconArrowDown } from '@/shared/icons/IconArrowDown';
import { throttle } from '@/shared/utils/throttle';

export const ScrollDown = ({
    chatContainerRef,
    messages
}: {
    chatContainerRef: React.RefObject<HTMLDivElement>,
    messages: Array<any>
}) => {
    if (messages.length === 0) return null;
    
    const [showScrollDown, setShowScrollDown] = useState(false);
    const [isVisible, setIsVisible] = useState(false);
    const timerRef = useRef<NodeJS.Timeout | null>(null);
   
    const checkScrollPosition = useCallback(() => {
        const container = chatContainerRef.current;
        if (!container) return;

        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }

        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
        if (!isNearBottom) {
            setShowScrollDown(true);
            setIsVisible(true);
        } else {
            setIsVisible(false);
            timerRef.current = setTimeout(() => {
                setShowScrollDown(false);
            }, 200);
        }
    }, [chatContainerRef]);

    const throttledCheckScrollPosition = useRef(
        throttle(checkScrollPosition, 100)
    );

    useEffect(() => {
        throttledCheckScrollPosition.current = throttle(checkScrollPosition, 100);
    }, [checkScrollPosition]);

    useEffect(() => {
        const container = chatContainerRef.current;
        if (!container) return;

        const mutationObserver = new MutationObserver(() => {
            throttledCheckScrollPosition.current();
        });
        mutationObserver.observe(container, {
            childList: true,
            subtree: true,
            characterData: true
        });
        
        return () => {
            mutationObserver.disconnect();
            if (timerRef.current) {
                clearTimeout(timerRef.current);
            }
        };
    }, [chatContainerRef]);

    useEffect(() => {
        const container = chatContainerRef.current;
        if (!container) return;

        const handleScroll = () => throttledCheckScrollPosition.current();
        
        container.addEventListener('scroll', handleScroll);
        return () => container.removeEventListener('scroll', handleScroll);
    }, [chatContainerRef]);

    const handleScrollDown = () => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }

        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTo({
                top: chatContainerRef.current.scrollHeight,
                behavior: 'smooth'
            });
        }
    };

    if (!showScrollDown) return null;

    return (
        <div className={`${styles.scrollDown} ${isVisible ? styles.show : ''}`} onClick={handleScrollDown}>
            <IconArrowDown />
        </div>
    );
};