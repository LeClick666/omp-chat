import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import styles from './Dropdown.module.scss';
import { IconChevronRight } from '@/shared/icons/IconChevronRight';
import { IconLock } from '@/shared/icons/IconLock';

// ========== Types ==========
export interface DropdownItem {
  id: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  disabled?: boolean;
  locked?: boolean; // Visual disabled state without blocking clicks
  separator?: boolean;
  submenu?: DropdownItem[];
  onSelect?: () => void;
}

export interface DropdownProps {
  items: DropdownItem[];
  selection?: { label: string; value: string };
  trigger: (props: { 
    isOpen: boolean; 
    toggle: () => void;
    ref: (node: HTMLElement | null) => void;
  }) => React.ReactNode;
  placement?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
}

interface MenuProps {
  items: DropdownItem[];
  selection?: DropdownProps['selection'];
  anchorEl: HTMLElement;
  placement: string;
  level: number;
  path: string[];
  hoverPath: string[];
  setHoverPath: (path: string[], delay?: number) => void;
  onClose: () => void;
  isVisible: boolean;
  isMobile: boolean;
  openSubmenuKeys: Set<string>;
  toggleSubmenu: (key: string) => void;
}

// ========== Constants ==========
const PORTAL_ID = 'dropdown-portal';
const GAP = 4;
const SUBMENU_GAP = 4;
const HOVER_DELAY = 100;
const ANIMATION_DURATION = 100;
const MOBILE_BREAKPOINT = 768;

// ========== Hooks ==========
const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState(() => 
    window.matchMedia(query).matches
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, [query]);

  return matches;
};

const useClickOutside = (
  ref: React.RefObject<HTMLElement>,
  handler: () => void,
  enabled: boolean
) => {
  useEffect(() => {
    if (!enabled) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const portal = document.getElementById(PORTAL_ID);
      
      if (ref.current?.contains(target) || portal?.contains(target)) {
        return;
      }
      handler();
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handler();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [ref, handler, enabled]);
};

// ========== Utilities ==========
const getOrCreatePortal = (): HTMLElement => {
  let portal = document.getElementById(PORTAL_ID);
  
  if (!portal) {
    portal = document.createElement('div');
    portal.id = PORTAL_ID;
    Object.assign(portal.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      pointerEvents: 'none',
      zIndex: '10002'
    });
    document.body.appendChild(portal);
  }
  
  return portal;
};

const calculatePosition = (
  anchorRect: DOMRect,
  placement: string,
  level: number,
  isMobile: boolean
): { top: number; left: number } => {
  if (level > 0) {
    const menuWidth = 200;
    
    if (isMobile) {
      const centerX = anchorRect.left + anchorRect.width / 2;
      const padding = 8;
      const left = Math.max(padding, Math.min(centerX - menuWidth / 2, window.innerWidth - menuWidth - padding));
      return { top: anchorRect.bottom + GAP, left };
    }
    
    const top = anchorRect.top - 8;
    let left = anchorRect.right + SUBMENU_GAP;
    
    if (left + menuWidth > window.innerWidth) {
      left = anchorRect.left - menuWidth - SUBMENU_GAP;
    }
    
    return { top, left };
  }

  const positions = {
    'bottom-left': { top: anchorRect.bottom + GAP, left: anchorRect.left },
    'bottom-right': { top: anchorRect.bottom + GAP, left: anchorRect.right },
    'top-left': { top: anchorRect.top - GAP, left: anchorRect.left },
    'top-right': { top: anchorRect.top - GAP, left: anchorRect.right }
  };

  return positions[placement as keyof typeof positions] || positions['bottom-left'];
};

const areAllSubmenuItemsLocked = (submenu?: DropdownItem[]): boolean => {
  if (!submenu?.length) return false;
  const active = submenu.filter(item => !item.separator);
  return active.length > 0 && active.every(item => item.locked || item.disabled);
};

const isItemDisabledOrLocked = (item: DropdownItem): boolean => {
  return item.disabled || item.locked || (item.submenu ? areAllSubmenuItemsLocked(item.submenu) : false);
};

const sortItemsByDisabled = (items: DropdownItem[]): DropdownItem[] => {
  const hasSeparators = items.some(item => item.separator);
  
  if (!hasSeparators) {
    return [...items].sort((a, b) => Number(isItemDisabledOrLocked(a)) - Number(isItemDisabledOrLocked(b)));
  }
  
  const result: DropdownItem[] = [];
  let section: DropdownItem[] = [];
  
  const sortAndPush = () => {
    if (section.length) {
      result.push(...section.sort((a, b) => Number(isItemDisabledOrLocked(a)) - Number(isItemDisabledOrLocked(b))));
      section = [];
    }
  };
  
  items.forEach(item => {
    if (item.separator) {
      sortAndPush();
      result.push(item);
    } else {
      section.push(item);
    }
  });
  
  sortAndPush();
  return result;
};

// ========== Components ==========
const Menu: React.FC<MenuProps> = ({
  items,
  selection,
  anchorEl,
  placement,
  level,
  path,
  hoverPath,
  setHoverPath,
  onClose,
  isVisible,
  isMobile,
  openSubmenuKeys,
  toggleSubmenu
}) => {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Record<string, HTMLLIElement | null>>({});

  // Calculate position
  useEffect(() => {
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const pos = calculatePosition(rect, placement, level, isMobile);
      setPosition(pos);
    };

    requestAnimationFrame(updatePosition);

    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);

    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [anchorEl, placement, level, isMobile]);

  const sortedItems = useMemo(() => sortItemsByDisabled(items), [items]);

  const ready = position !== null;
  useLayoutEffect(() => {
    if (!selection || !ready || !isVisible) return;
    const initial = itemRefs.current[selection.value] ?? menuRef.current?.querySelector<HTMLElement>('[role="option"]');
    initial?.focus({ preventScroll: true });
    initial?.scrollIntoView({ block: 'nearest' });
  }, [ready, isVisible, selection?.value]);

  const onOptionKeyDown = (event: React.KeyboardEvent<HTMLLIElement>) => {
    const row = event.currentTarget;
    const menu = menuRef.current!;
    let next: Element | null;
    switch (event.key) {
      case 'ArrowDown': next = row.nextElementSibling ?? menu.firstElementChild; break;
      case 'ArrowUp': next = row.previousElementSibling ?? menu.lastElementChild; break;
      case 'Home': next = menu.firstElementChild; break;
      case 'End': next = menu.lastElementChild; break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        row.click();
        return;
      case 'Tab':
      case 'Escape':
        onClose();
        anchorEl.focus();
        return;
      default: return;
    }
    event.preventDefault();
    if (next instanceof HTMLElement) next.focus();
  };

  const handleItemClick = (item: DropdownItem, itemKey: string) => {
    if (item.disabled) return;

    const hasSubmenu = item.submenu?.length;
    const isSubmenuLocked = areAllSubmenuItemsLocked(item.submenu);
    
    if (isSubmenuLocked || !hasSubmenu) {
      if (selection) anchorEl.focus({ preventScroll: true });
      item.onSelect?.();
      onClose();
      return;
    }

    if (isMobile) {
      toggleSubmenu(itemKey);
    }
  };

  const handleMouseEnter = (itemPath: string[]) => {
    if (!isMobile && isVisible) {
      setHoverPath(itemPath, 0);
    }
  };

  const handleMouseLeave = () => {
    if (!isMobile && isVisible && level === 0) {
      setHoverPath(path, HOVER_DELAY);
    }
  };

  if (!position) return null;

  const isRightAligned = placement.includes('right');
  const isTopRoot = (placement === 'top-left' || placement === 'top-right') && level === 0;

  return (
    <div
      style={{
        position: 'fixed',
        top: position.top,
        left: isRightAligned && level === 0 ? 'auto' : position.left,
        right: isRightAligned && level === 0 ? `${window.innerWidth - position.left}px` : 'auto',
        transform: isTopRoot ? 'translateY(calc(-100% - 4px))' : undefined,
        pointerEvents: isVisible ? 'auto' : 'none',
        zIndex: 10003 + level
      }}
    >
      <ul
        ref={menuRef}
        className={`${styles.menu} ${isVisible ? styles.show : styles.hide}`}
        role={selection ? 'listbox' : undefined}
        aria-label={selection?.label}
        aria-hidden={!isVisible}
        style={isTopRoot ? {
          maxHeight: `min(70dvh, 500px, ${position.top - 12}px)`,
          transformOrigin: isRightAligned ? 'bottom right' : 'bottom left'
        } : undefined}
        onMouseLeave={handleMouseLeave}
      >
        {sortedItems.map(item => {
          if (item.separator) {
            return <li key={item.id} className={styles.separator}><hr /></li>;
          }

          const itemPath = [...path, item.id];
          const itemKey = `${path.join('-')}-${item.id}`;
          const hasSubmenu = !!item.submenu?.length;
          const isSubmenuLocked = areAllSubmenuItemsLocked(item.submenu);
          const isDisabled = item.disabled || item.locked || isSubmenuLocked;
          
          const isSubmenuOpen = isMobile
            ? openSubmenuKeys.has(itemKey)
            : hoverPath.length >= itemPath.length && itemPath.every((id, idx) => hoverPath[idx] === id);

          return (
            <li
              key={item.id}
              ref={el => { itemRefs.current[item.id] = el; }}
              role={selection ? 'option' : undefined}
              aria-selected={selection ? selection.value === item.id : undefined}
              tabIndex={selection ? -1 : undefined}
              onKeyDown={selection ? onOptionKeyDown : undefined}
              className={`${styles.item} ${isDisabled ? styles.disabled : ''}`}
              onMouseEnter={() => handleMouseEnter(itemPath)}
              onClick={() => handleItemClick(item, itemKey)}
            >
              <div className={styles.itemContent}>
                <div className={styles.itemContentLeft}>
                  {item.icon}
                  {item.children}
                </div>
                {(item.rightIcon || hasSubmenu) && (
                  <div className={styles.itemContentRight}>
                    {item.rightIcon}
                    {hasSubmenu && (isSubmenuLocked 
                      ? <IconLock fill="var(--text-color)" />
                      : <IconChevronRight />
                    )}
                  </div>
                )}
              </div>

              {hasSubmenu && !isSubmenuLocked && itemRefs.current[item.id] && (
                <SubmenuPortal
                  items={item.submenu!}
                  anchorEl={itemRefs.current[item.id]!}
                  level={level}
                  path={itemPath}
                  hoverPath={hoverPath}
                  setHoverPath={setHoverPath}
                  onClose={onClose}
                  isOpen={isSubmenuOpen}
                  isParentVisible={isVisible}
                  isMobile={isMobile}
                  openSubmenuKeys={openSubmenuKeys}
                  toggleSubmenu={toggleSubmenu}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

interface SubmenuPortalProps {
  items: DropdownItem[];
  anchorEl: HTMLElement;
  level: number;
  path: string[];
  hoverPath: string[];
  setHoverPath: (path: string[], delay?: number) => void;
  onClose: () => void;
  isOpen: boolean;
  isParentVisible: boolean;
  isMobile: boolean;
  openSubmenuKeys: Set<string>;
  toggleSubmenu: (key: string) => void;
}

const SubmenuPortal: React.FC<SubmenuPortalProps> = ({
  items,
  anchorEl,
  level,
  path,
  hoverPath,
  setHoverPath,
  onClose,
  isOpen,
  isParentVisible,
  isMobile,
  openSubmenuKeys,
  toggleSubmenu
}) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (isOpen && isParentVisible) {
      setIsVisible(true);
    } else if (isVisible) {
      const timer = setTimeout(() => setIsVisible(false), ANIMATION_DURATION);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isParentVisible, isVisible]);

  if (!isVisible || !isParentVisible) return null;

  return createPortal(
    <Menu
      items={items}
      anchorEl={anchorEl}
      placement={isMobile ? 'bottom-left' : 'bottom-right'}
      level={level + 1}
      path={path}
      hoverPath={hoverPath}
      setHoverPath={setHoverPath}
      onClose={onClose}
      isVisible={isOpen}
      isMobile={isMobile}
      openSubmenuKeys={openSubmenuKeys}
      toggleSubmenu={toggleSubmenu}
    />,
    getOrCreatePortal()
  );
};

export const Dropdown: React.FC<DropdownProps> = ({
  items,
  selection,
  trigger,
  placement = 'bottom-left'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [hoverPath, setHoverPath] = useState<string[]>([]);
  const [openSubmenuKeys, setOpenSubmenuKeys] = useState<Set<string>>(new Set());
  const triggerRef = useRef<HTMLElement | null>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout>();

  const isMobile = useMediaQuery(`(max-width: ${MOBILE_BREAKPOINT}px)`);

  const toggle = useCallback(() => setIsOpen(prev => !prev), []);

  const close = useCallback(() => {
    setIsOpen(false);
    setHoverPath([]);
    setOpenSubmenuKeys(new Set());
    hoverTimeoutRef.current && clearTimeout(hoverTimeoutRef.current);
  }, []);

  const setHoverPathWithDelay = useCallback((newPath: string[], delay: number = 0) => {
    hoverTimeoutRef.current && clearTimeout(hoverTimeoutRef.current);
    delay > 0 
      ? hoverTimeoutRef.current = setTimeout(() => setHoverPath(newPath), delay)
      : setHoverPath(newPath);
  }, []);

  const toggleSubmenu = useCallback((key: string) => {
    setOpenSubmenuKeys(prev => {
      const newSet = new Set(prev);
      if (newSet.has(key)) {
        newSet.delete(key);
      } else {
        // Close siblings at the same level
        const currentLevel = key.split('-').length - 1;
        const filtered = new Set<string>();
        for (const existingKey of newSet) {
          const keyLevel = existingKey.split('-').length - 1;
          if (keyLevel < currentLevel) {
            filtered.add(existingKey);
          }
        }
        filtered.add(key);
        return filtered;
      }
      return newSet;
    });
  }, []);

  const setTriggerRef = useCallback((node: HTMLElement | null) => {
    triggerRef.current = node;
  }, []);

  // Handle visibility animation
  useEffect(() => {
    if (isOpen) {
      setIsVisible(true);
    } else {
      const timer = setTimeout(() => setIsVisible(false), 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => hoverTimeoutRef.current && clearTimeout(hoverTimeoutRef.current);
  }, []);

  useClickOutside(triggerRef, close, isOpen);

  return (
    <>
      {trigger({ isOpen, toggle, ref: setTriggerRef })}

      {isVisible && triggerRef.current && createPortal(
        <Menu
          items={items}
          anchorEl={triggerRef.current}
          selection={selection}
          placement={placement}
          level={0}
          path={[]}
          hoverPath={hoverPath}
          setHoverPath={setHoverPathWithDelay}
          onClose={close}
          isVisible={isOpen}
          isMobile={isMobile}
          openSubmenuKeys={openSubmenuKeys}
          toggleSubmenu={toggleSubmenu}
        />,
        getOrCreatePortal()
      )}
    </>
  );
};

export default Dropdown;