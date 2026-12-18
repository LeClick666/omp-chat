import { useEffect, useRef, useState } from 'react';
import styles from './Tabs.module.scss';

export type Tab = {
    id: string;
    label: string;
};

export function Tabs({ tabs, activeTab, setActiveTab }: { tabs: Tab[], activeTab: string, setActiveTab: (tab: string) => void }) {
    const tabsRef = useRef<HTMLDivElement>(null);
    const sliderRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        sliderRef.current?.classList.add(styles.animated);
    }, []);

    useEffect(() => {
        if (tabsRef.current) {
            const activeTabElement = tabsRef.current.querySelector(`[data-tab-id="${activeTab}"]`) as HTMLButtonElement;
            if (activeTabElement) {
                const containerRect = tabsRef.current.getBoundingClientRect();
                const tabRect = activeTabElement.getBoundingClientRect();
                
                const containerStyle = window.getComputedStyle(tabsRef.current);
                const paddingLeft = parseFloat(containerStyle.paddingLeft);
                
                sliderRef.current.style.width = `${activeTabElement.offsetWidth}px`;
                sliderRef.current.style.transform = `translateX(${tabRect.left - containerRect.left - paddingLeft}px)`;
            }
        }
    }, [activeTab, tabs]);

    return (
        <div className={styles.tabs} ref={tabsRef}>
            <div ref={sliderRef} className={`${styles.slider}`} />
            {tabs.map((tab) => (
                <button 
                    key={tab.id} 
                    data-tab-id={tab.id}
                    className={`${styles.tab} ${activeTab === tab.id ? styles.active : ''}`} 
                    onClick={() => setActiveTab(tab.id)}
                >
                    {tab.label}
                </button>
            ))}
        </div>
    );
}