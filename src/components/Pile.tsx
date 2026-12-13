import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { Card as CardType, PileType } from '../logic/types';
import { isValidTableauStack } from '../logic/solitaire';
import { Card } from './Card';
import styles from './Pile.module.css';

interface PileProps {
    id: string;
    cards: CardType[];
    type: PileType;
    suitSymbol?: string;
    isValidDropTarget?: boolean;
    isHintTarget?: boolean;
    hintCardId?: string | null;
    draggingCardIds?: Set<string>;
    onCardClick?: (card: CardType) => void;
    onCardDoubleClick?: (card: CardType) => void;
    onCardSingleTap?: (card: CardType) => void;
}

export const Pile: React.FC<PileProps> = ({
    id,
    cards,
    type,
    suitSymbol,
    isValidDropTarget = false,
    isHintTarget = false,
    hintCardId = null,
    draggingCardIds,
    onCardClick,
    onCardDoubleClick,
    onCardSingleTap
}) => {
    const { setNodeRef, isOver } = useDroppable({
        id: id,
        data: { type, pileId: id },
    });

    const isTableau = type === 'tableau';
    const stackCount = Math.max(cards.length, 1);
    const tableauStyle = isTableau
        ? ({ '--stack-count': stackCount } as React.CSSProperties)
        : undefined;

    const pileHighlightClass = [
        isValidDropTarget ? styles.dropTargetValid : '',
        isOver && isValidDropTarget ? styles.dropTargetOver : '',
        isHintTarget ? styles.hintTarget : ''
    ].filter(Boolean).join(' ');

    return (
        <div
            ref={setNodeRef}
            className={`${styles.pile} ${isTableau ? styles.tableauPile : ''} ${pileHighlightClass}`}
            style={tableauStyle}
        >
            {cards.length === 0 && (
                <div className={styles.emptyPlaceholder}>
                    {suitSymbol && <span className={styles.suitHint}>{suitSymbol}</span>}
                </div>
            )}

            {cards.map((card, index) => {
                const style: React.CSSProperties = isTableau ? {
                    position: 'absolute',
                    top: `calc(${index} * var(--stack-offset))`,
                } : {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                };

                const isTopCard = index === cards.length - 1;
                const isDraggable = isTableau
                    ? card.faceUp && isValidTableauStack(cards.slice(index))
                    : card.faceUp && isTopCard;

                return (
                    <Card
                        key={card.id}
                        card={card}
                        isDraggable={isDraggable}
                        isHinted={hintCardId === card.id}
                        isHiddenByDrag={Boolean(draggingCardIds?.has(card.id))}
                        style={style}
                        onClick={() => onCardClick?.(card)}
                        onDoubleClick={() => onCardDoubleClick?.(card)}
                        onSingleTap={() => onCardSingleTap?.(card)}
                    />
                );
            })}
        </div>
    );
};
