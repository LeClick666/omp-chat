import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import styles from './Hint.module.scss';

export interface HintProps {
	children: React.ReactNode;
	content: React.ReactNode;
	placement?: 'top' | 'bottom' | 'left' | 'right';
	delay?: number;
	disabled?: boolean;
	interactive?: boolean;
}

const PORTAL_ID = 'hint-portal';
const GAP = 8;
const SHOW_DELAY = 300;
const HIDE_DELAY = 150;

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
			zIndex: '99999'
		});
		document.body.appendChild(portal);
	}

	return portal;
};

const calculatePosition = (
	anchorRect: DOMRect,
	tooltipRect: DOMRect,
	placement: string
): { top: number; left: number; actualPlacement: string } => {
	const viewport = {
		width: window.innerWidth,
		height: window.innerHeight
	};

	const padding = 8;

	const positions = {
		top: {
			top: anchorRect.top - tooltipRect.height - GAP,
			left: anchorRect.left + anchorRect.width / 2 - tooltipRect.width / 2
		},
		bottom: {
			top: anchorRect.bottom + GAP,
			left: anchorRect.left + anchorRect.width / 2 - tooltipRect.width / 2
		},
		left: {
			top: anchorRect.top + anchorRect.height / 2 - tooltipRect.height / 2,
			left: anchorRect.left - tooltipRect.width - GAP
		},
		right: {
			top: anchorRect.top + anchorRect.height / 2 - tooltipRect.height / 2,
			left: anchorRect.right + GAP
		}
	};

	let position = positions[placement as keyof typeof positions] || positions.top;
	let actualPlacement = placement;

	const fitsTop = position.top >= padding;
	const fitsBottom = position.top + tooltipRect.height <= viewport.height - padding;
	const fitsLeft = position.left >= padding;
	const fitsRight = position.left + tooltipRect.width <= viewport.width - padding;

	if (placement === 'top' && !fitsTop && fitsBottom) {
		position = positions.bottom;
		actualPlacement = 'bottom';
	} else if (placement === 'bottom' && !fitsBottom && fitsTop) {
		position = positions.top;
		actualPlacement = 'top';
	}

	if (placement === 'left' && !fitsLeft && fitsRight) {
		position = positions.right;
		actualPlacement = 'right';
	} else if (placement === 'right' && !fitsRight && fitsLeft) {
		position = positions.left;
		actualPlacement = 'left';
	}

	position.left = Math.max(
		padding,
		Math.min(position.left, viewport.width - tooltipRect.width - padding)
	);
	position.top = Math.max(
		padding,
		Math.min(position.top, viewport.height - tooltipRect.height - padding)
	);

	return { ...position, actualPlacement };
};

interface TooltipProps {
	content: React.ReactNode;
	anchorEl: HTMLElement;
	placement: string;
	isVisible: boolean;
	interactive: boolean;
	onMouseEnter?: () => void;
	onMouseLeave?: () => void;
}

const Tooltip: React.FC<TooltipProps> = ({ 
	content, 
	anchorEl, 
	placement, 
	isVisible, 
	interactive,
	onMouseEnter,
	onMouseLeave
}) => {
	const [position, setPosition] = useState<{ top: number; left: number; actualPlacement: string } | null>(null);
	const tooltipRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const updatePosition = () => {
			if (!tooltipRef.current) return;

			const anchorRect = anchorEl.getBoundingClientRect();
			const tooltipRect = tooltipRef.current.getBoundingClientRect();
			const pos = calculatePosition(anchorRect, tooltipRect, placement);
			setPosition(pos);
		};

		if (isVisible) {
			requestAnimationFrame(updatePosition);

			window.addEventListener('scroll', updatePosition, true);
			window.addEventListener('resize', updatePosition);

			return () => {
				window.removeEventListener('scroll', updatePosition, true);
				window.removeEventListener('resize', updatePosition);
			};
		}
	}, [anchorEl, placement, isVisible]);

	if (!position) {
		return (
			<div
				ref={tooltipRef}
				className={styles.tooltip}
				style={{
					position: 'fixed',
					top: -9999,
					left: -9999,
					opacity: 0,
					pointerEvents: 'none'
				}}
			>
				<div className={styles.content}>{content}</div>
			</div>
		);
	}

	return (
		<div
			ref={tooltipRef}
			className={`${styles.tooltip} ${styles[position.actualPlacement]} ${isVisible ? styles.show : styles.hide} ${interactive ? styles.interactive : ''}`}
			style={{
				position: 'fixed',
				top: position.top,
				left: position.left,
				pointerEvents: interactive ? 'auto' : 'none'
			}}
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
		>
			<div className={styles.content}>{content}</div>
		</div>
	);
};

export function Hint({ 
	children, 
	content, 
	placement = 'top', 
	delay = SHOW_DELAY, 
	disabled = false,
	interactive = true
}: HintProps) {
	const [isOpen, setIsOpen] = useState(false);
	const [isVisible, setIsVisible] = useState(false);
	const triggerRef = useRef<HTMLDivElement>(null);
	const showTimeoutRef = useRef<NodeJS.Timeout>();
	const hideTimeoutRef = useRef<NodeJS.Timeout>();
	const isOverTooltipRef = useRef(false);

	const show = useCallback(() => {
		if (disabled) return;

		if (hideTimeoutRef.current) {
			clearTimeout(hideTimeoutRef.current);
		}

		showTimeoutRef.current = setTimeout(() => {
			setIsOpen(true);
			setIsVisible(true);
		}, delay);
	}, [delay, disabled]);

	const hide = useCallback(() => {
		if (showTimeoutRef.current) {
			clearTimeout(showTimeoutRef.current);
		}

		hideTimeoutRef.current = setTimeout(() => {
			if (interactive && isOverTooltipRef.current) {
				return;
			}

			setIsVisible(false);
			setTimeout(() => setIsOpen(false), 150);
		}, HIDE_DELAY);
	}, [interactive]);

	const handleTooltipMouseEnter = useCallback(() => {
		if (!interactive) return;
		
		isOverTooltipRef.current = true;
		
		if (hideTimeoutRef.current) {
			clearTimeout(hideTimeoutRef.current);
		}
	}, [interactive]);

	const handleTooltipMouseLeave = useCallback(() => {
		if (!interactive) return;
		
		isOverTooltipRef.current = false;
		hide();
	}, [interactive, hide]);

	useEffect(() => {
		return () => {
			if (showTimeoutRef.current) {
				clearTimeout(showTimeoutRef.current);
			}
			if (hideTimeoutRef.current) {
				clearTimeout(hideTimeoutRef.current);
			}
		};
	}, []);

	return (
		<div
			className={styles.hint}
			ref={triggerRef}
			onMouseEnter={show}
			onMouseLeave={hide}
			onFocus={show}
			onBlur={hide}
		>
			{children}
			{isOpen && triggerRef.current && createPortal(
				<Tooltip
					content={content}
					anchorEl={triggerRef.current}
					placement={placement}
					isVisible={isVisible}
					interactive={interactive}
					onMouseEnter={handleTooltipMouseEnter}
					onMouseLeave={handleTooltipMouseLeave}
				/>,
				getOrCreatePortal()
			)}
		</div>
	);
}