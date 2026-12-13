import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { Card as CardType } from '../logic/types';
import styles from './Card.module.css';

interface CardProps {
    card: CardType;
    isDraggable?: boolean;
    isHinted?: boolean;
    isHiddenByDrag?: boolean;
    onClick?: () => void;
    onDoubleClick?: () => void;
    onSingleTap?: () => void;
    style?: React.CSSProperties;
}

export const Card: React.FC<CardProps> = ({
    card,
    isDraggable = false,
    isHinted = false,
    isHiddenByDrag = false,
    onClick,
    onDoubleClick,
    onSingleTap,
    style
}) => {
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
        id: card.id,
        data: card,
        disabled: !isDraggable,
    });
    const lastTapRef = React.useRef<number>(0);
    const singleTapTimerRef = React.useRef<number | null>(null);
    const pointerDownRef = React.useRef<{ x: number; y: number } | null>(null);

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        pointerDownRef.current = { x: event.clientX, y: event.clientY };
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        if (isDragging) {
            pointerDownRef.current = null;
            return;
        }

        if (pointerDownRef.current) {
            const dx = Math.abs(event.clientX - pointerDownRef.current.x);
            const dy = Math.abs(event.clientY - pointerDownRef.current.y);
            const DRAG_THRESHOLD = 10;

            if (dx > DRAG_THRESHOLD || dy > DRAG_THRESHOLD) {
                pointerDownRef.current = null;
                if (singleTapTimerRef.current) {
                    window.clearTimeout(singleTapTimerRef.current);
                    singleTapTimerRef.current = null;
                }
                return;
            }
        }
        pointerDownRef.current = null;

        const now = Date.now();
        const DOUBLE_TAP_THRESHOLD = 220;

        if (now - lastTapRef.current < DOUBLE_TAP_THRESHOLD) {
            if (singleTapTimerRef.current) {
                window.clearTimeout(singleTapTimerRef.current);
                singleTapTimerRef.current = null;
            }
            lastTapRef.current = 0;
            onDoubleClick?.();
        } else {
            lastTapRef.current = now;

            if (singleTapTimerRef.current) {
                window.clearTimeout(singleTapTimerRef.current);
            }

            singleTapTimerRef.current = window.setTimeout(() => {
                onSingleTap?.();
                singleTapTimerRef.current = null;
            }, DOUBLE_TAP_THRESHOLD);
        }
    };

    React.useEffect(() => {
        return () => {
            if (singleTapTimerRef.current) {
                window.clearTimeout(singleTapTimerRef.current);
            }
        };
    }, []);

    if (!card.faceUp) {
        return (
            <div
                className={`${styles.card} ${styles.faceDown} ${isDraggable ? styles.draggable : styles.static}`}
                style={{ ...style }}
                onClick={onClick}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
            />
        );
    }

    const imageUrl = `/svg-cards/${card.rank}_of_${card.suit}.svg`;
    const dimmed = isDragging || isHiddenByDrag;

    return (
        <div
            ref={setNodeRef}
            {...listeners}
            {...attributes}
            className={`${styles.card} ${isDraggable ? styles.draggable : styles.static} ${isHinted ? styles.hinted : ''}`}
            style={{
                ...style,
                opacity: dimmed ? 0.28 : 1,
                backgroundImage: `url(${imageUrl})`,
                backgroundSize: '100% 100%',
                backgroundRepeat: 'no-repeat'
            }}
            onClick={onClick}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
        />
    );
};
