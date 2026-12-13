import type { Card, GameState, HintMove, Suit } from './types';
import { createDeck, shuffleDeck, getCardColor, getRankValue, getRandomDealNumber } from './deck';

const getDeckForDeal = (dealOrder?: string[], seed?: number | null): Card[] => {
    const baseDeck = createDeck();
    if (!dealOrder) return shuffleDeck(baseDeck, seed);
    if (dealOrder.length !== baseDeck.length) return shuffleDeck(baseDeck, seed);

    const deckMap = new Map(baseDeck.map(card => [card.id, card]));
    const ordered: Card[] = [];

    for (const id of dealOrder) {
        const card = deckMap.get(id);
        if (!card) return shuffleDeck(baseDeck, seed);
        ordered.push(card);
    }

    return ordered;
};

export const initializeGame = (
    dealOrder?: string[],
    requestedDealNumber?: number | null,
    isDailyChallenge = false
): GameState => {
    const hasExplicitSeed = typeof requestedDealNumber === 'number' && Number.isFinite(requestedDealNumber);
    const maxAttempts = dealOrder || hasExplicitSeed ? 1 : 40;
    let attempts = 0;
    let tableau: Card[][] = [];
    let freeCells: (Card | null)[] = [];
    let foundations = {
        hearts: [],
        diamonds: [],
        clubs: [],
        spades: [],
    };
    let currentDealOrder: string[] = [];
    let currentDealNumber: number | null = hasExplicitSeed
        ? Math.max(1, Math.floor(requestedDealNumber!))
        : (dealOrder ? null : getRandomDealNumber());
    let isStuck = false;

    do {
        if (!dealOrder && !hasExplicitSeed && attempts > 0) {
            currentDealNumber = getRandomDealNumber();
        }
        const deck = getDeckForDeal(dealOrder, currentDealNumber);
        currentDealOrder = deck.map(card => card.id);
        tableau = Array.from({ length: 8 }, () => []);
        freeCells = [null, null, null, null];

        // Deal all cards to tableau (FreeCell style)
        // 4 columns of 7 cards, 4 columns of 6 cards
        let col = 0;
        while (deck.length > 0) {
            const card = deck.pop();
            if (card) {
                card.faceUp = true; // All cards face up in FreeCell
                tableau[col].push(card);
                col = (col + 1) % 8;
            }
        }

        foundations = {
            hearts: [],
            diamonds: [],
            clubs: [],
            spades: [],
        };

        isStuck = !hasAvailableMoves(tableau, freeCells, foundations);
        attempts += 1;
    } while (!dealOrder && !hasExplicitSeed && isStuck && attempts < maxAttempts);

    return {
        stock: [], // Empty for FreeCell
        waste: [], // Empty for FreeCell
        foundations,
        tableau,
        freeCells,
        score: 0,
        moves: 0,
        startTime: Date.now(),
        elapsedSeconds: 0,
        isWon: false,
        isStuck,
        dealOrder: currentDealOrder,
        dealNumber: currentDealNumber,
        isDailyChallenge
    };
};

export const canMoveToFoundation = (card: Card, foundationPile: Card[]): boolean => {
    if (foundationPile.length === 0) {
        return card.rank === 'A';
    }
    const topCard = foundationPile[foundationPile.length - 1];
    return card.suit === topCard.suit && getRankValue(card.rank) === getRankValue(topCard.rank) + 1;
};

export const canMoveToTableau = (card: Card, tableauPile: Card[]): boolean => {
    if (tableauPile.length === 0) {
        return true; // Any card can move to an empty tableau column in FreeCell
    }
    const topCard = tableauPile[tableauPile.length - 1];
    return getCardColor(card.suit) !== getCardColor(topCard.suit) &&
        getRankValue(card.rank) === getRankValue(topCard.rank) - 1;
};

export const canMoveToFreeCell = (freeCells: (Card | null)[], index: number): boolean => {
    return freeCells[index] === null;
};

export const isValidTableauStack = (cards: Card[]): boolean => {
    if (cards.length === 0) return false;
    for (let i = 0; i < cards.length - 1; i++) {
        const current = cards[i];
        const next = cards[i + 1];
        const isAlternating = getCardColor(current.suit) !== getCardColor(next.suit);
        const isDescending = getRankValue(current.rank) === getRankValue(next.rank) + 1;
        if (!isAlternating || !isDescending) return false;
    }
    return true;
};

export const getMaxMovableCards = (
    tableau: Card[][],
    freeCells: (Card | null)[],
    fromPileIndex: number,
    toPileIndex: number
): number => {
    const emptyFreeCells = freeCells.filter(card => card === null).length;
    const emptyTableau = tableau.filter((pile, index) => pile.length === 0 && index !== fromPileIndex).length;
    const isTargetEmpty = tableau[toPileIndex].length === 0;
    const usableEmptyTableau = isTargetEmpty ? Math.max(0, emptyTableau - 1) : emptyTableau;
    return (emptyFreeCells + 1) * (2 ** usableEmptyTableau);
};

export const hasAvailableMoves = (
    tableau: Card[][],
    freeCells: (Card | null)[],
    foundations: { [key in Suit]: Card[] }
): boolean => {
    for (const pile of tableau) {
        if (!pile.length) continue;
        const card = pile[pile.length - 1];
        if (canMoveToFoundation(card, foundations[card.suit])) return true;
    }

    for (const card of freeCells) {
        if (card && canMoveToFoundation(card, foundations[card.suit])) return true;
    }

    const emptyFreeCells = freeCells.filter(card => card === null).length;
    if (emptyFreeCells > 0) {
        if (tableau.some(pile => pile.length > 0)) return true;
        if (freeCells.some(card => card !== null)) return true;
    }

    for (const card of freeCells) {
        if (!card) continue;
        for (const pile of tableau) {
            if (canMoveToTableau(card, pile)) return true;
        }
    }

    for (const pile of Object.values(foundations)) {
        if (!pile.length) continue;
        const card = pile[pile.length - 1];
        for (const targetPile of tableau) {
            if (canMoveToTableau(card, targetPile)) return true;
        }
    }

    for (let fromIndex = 0; fromIndex < tableau.length; fromIndex++) {
        const sourcePile = tableau[fromIndex];
        if (!sourcePile.length) continue;

        for (let startIndex = 0; startIndex < sourcePile.length; startIndex++) {
            const stack = sourcePile.slice(startIndex);
            if (!isValidTableauStack(stack)) continue;

            for (let toIndex = 0; toIndex < tableau.length; toIndex++) {
                if (toIndex === fromIndex) continue;
                if (!canMoveToTableau(stack[0], tableau[toIndex])) continue;

                const maxMovable = getMaxMovableCards(tableau, freeCells, fromIndex, toIndex);
                if (stack.length <= maxMovable) return true;
            }
        }
    }

    return false;
};

export const checkWinCondition = (foundations: { [key in Suit]: Card[] }): boolean => {
    return Object.values(foundations).every(pile => pile.length === 13);
};

export interface AutoMoveDestination {
    type: 'foundation' | 'tableau' | 'freecell' | null;
    index?: number;
    cardsToMove: Card[];
}

export const findAutoMoveDestination = (
    card: Card,
    cardIndex: number,
    sourcePile: Card[],
    sourcePileType: 'tableau' | 'freecell',
    tableau: Card[][],
    freeCells: (Card | null)[],
    foundations: { [key in Suit]: Card[] },
    sourcePileIndex?: number
): AutoMoveDestination => {
    // Determine cards to move
    let cardsToMove: Card[] = [card];

    if (sourcePileType === 'tableau' && cardIndex < sourcePile.length - 1) {
        // Card is in middle of tableau pile - check if cards below form valid stack
        const potentialStack = sourcePile.slice(cardIndex);
        if (isValidTableauStack(potentialStack)) {
            cardsToMove = potentialStack;
        }
        // If not a valid stack, only move the single card (which will likely fail)
    }

    // Priority 1 - Foundation (only for single cards)
    if (cardsToMove.length === 1) {
        if (canMoveToFoundation(card, foundations[card.suit])) {
            return { type: 'foundation', cardsToMove };
        }
    }

    // Priority 2 - Tableau. Prefer extending an existing stack; an empty
    // column is useful, but should only be consumed when no occupied pile fits.
    const tableauCandidates = tableau
        .map((targetPile, index) => ({ targetPile, index }))
        .filter(({ index }) => sourcePileType !== 'tableau' || sourcePileIndex !== index)
        .sort((a, b) => Number(a.targetPile.length === 0) - Number(b.targetPile.length === 0));

    for (const { targetPile, index } of tableauCandidates) {
        // Check if top card of stack can move to this pile
        if (canMoveToTableau(cardsToMove[0], targetPile)) {
            // For tableau-to-tableau, verify we can move the stack
            if (sourcePileType === 'tableau' && sourcePileIndex !== undefined) {
                const maxMovable = getMaxMovableCards(tableau, freeCells, sourcePileIndex, index);
                if (cardsToMove.length <= maxMovable) {
                    return { type: 'tableau', index, cardsToMove };
                }
            } else {
                // From freecell - always single card, so can move
                return { type: 'tableau', index, cardsToMove };
            }
        }
    }

    // Priority 3 - Free Cell (only for single cards)
    if (cardsToMove.length === 1) {
        for (let i = 0; i < freeCells.length; i++) {
            if (canMoveToFreeCell(freeCells, i)) {
                return { type: 'freecell', index: i, cardsToMove };
            }
        }
    }

    // No valid move found
    return { type: null, cardsToMove: [] };
};

export const isSafeToAutoFoundation = (
    card: Card,
    foundations: { [key in Suit]: Card[] }
): boolean => {
    if (!canMoveToFoundation(card, foundations[card.suit])) return false;

    const rankVal = getRankValue(card.rank);
    if (rankVal <= 2) return true; // Aces and 2s are always safe

    const oppositeSuits: Suit[] = getCardColor(card.suit) === 'red'
        ? ['clubs', 'spades']
        : ['hearts', 'diamonds'];

    return oppositeSuits.every((suit) => foundations[suit].length >= rankVal - 1);
};

export const applySafeAutoFoundations = (
    tableau: Card[][],
    freeCells: (Card | null)[],
    foundations: { [key in Suit]: Card[] }
): {
    tableau: Card[][];
    freeCells: (Card | null)[];
    foundations: { [key in Suit]: Card[] };
    movedCount: number;
} => {
    const nextTableau = tableau.map(pile => [...pile]);
    const nextFreeCells = [...freeCells];
    const nextFoundations: { [key in Suit]: Card[] } = {
        hearts: [...foundations.hearts],
        diamonds: [...foundations.diamonds],
        clubs: [...foundations.clubs],
        spades: [...foundations.spades],
    };

    let movedCount = 0;
    let moved = true;

    while (moved) {
        moved = false;

        for (let i = 0; i < nextFreeCells.length; i++) {
            const card = nextFreeCells[i];
            if (card && isSafeToAutoFoundation(card, nextFoundations)) {
                nextFreeCells[i] = null;
                nextFoundations[card.suit] = [...nextFoundations[card.suit], card];
                movedCount += 1;
                moved = true;
            }
        }

        for (let i = 0; i < nextTableau.length; i++) {
            const pile = nextTableau[i];
            if (!pile.length) continue;
            const card = pile[pile.length - 1];
            if (isSafeToAutoFoundation(card, nextFoundations)) {
                nextTableau[i] = pile.slice(0, -1);
                nextFoundations[card.suit] = [...nextFoundations[card.suit], card];
                movedCount += 1;
                moved = true;
            }
        }
    }

    return {
        tableau: nextTableau,
        freeCells: nextFreeCells,
        foundations: nextFoundations,
        movedCount
    };
};

const formatCardLabel = (card: Card): string => {
    const suitSymbol: Record<Suit, string> = {
        hearts: '♥',
        diamonds: '♦',
        clubs: '♣',
        spades: '♠'
    };
    return `${card.rank}${suitSymbol[card.suit]}`;
};

export const findHintMove = (
    tableau: Card[][],
    freeCells: (Card | null)[],
    foundations: { [key in Suit]: Card[] }
): HintMove | null => {
    // 1. Foundation moves (prefer safe foundation moves first)
    const foundationCandidates: { hint: HintMove; safe: boolean; rank: number }[] = [];

    for (let i = 0; i < freeCells.length; i++) {
        const card = freeCells[i];
        if (card && canMoveToFoundation(card, foundations[card.suit])) {
            foundationCandidates.push({
                safe: isSafeToAutoFoundation(card, foundations),
                rank: getRankValue(card.rank),
                hint: {
                    cardId: card.id,
                    fromType: 'freecell',
                    fromIndex: i,
                    toType: 'foundation',
                    toSuit: card.suit,
                    description: `Move ${formatCardLabel(card)} to Foundation`
                }
            });
        }
    }

    for (let i = 0; i < tableau.length; i++) {
        const pile = tableau[i];
        if (!pile.length) continue;
        const card = pile[pile.length - 1];
        if (canMoveToFoundation(card, foundations[card.suit])) {
            foundationCandidates.push({
                safe: isSafeToAutoFoundation(card, foundations),
                rank: getRankValue(card.rank),
                hint: {
                    cardId: card.id,
                    fromType: 'tableau',
                    fromIndex: i,
                    toType: 'foundation',
                    toSuit: card.suit,
                    description: `Move ${formatCardLabel(card)} to Foundation`
                }
            });
        }
    }

    if (foundationCandidates.length > 0) {
        foundationCandidates.sort((a, b) => Number(b.safe) - Number(a.safe) || a.rank - b.rank);
        return foundationCandidates[0].hint;
    }

    // 2. Move from FreeCell to an occupied Tableau pile
    for (let i = 0; i < freeCells.length; i++) {
        const card = freeCells[i];
        if (!card) continue;
        for (let t = 0; t < tableau.length; t++) {
            if (tableau[t].length > 0 && canMoveToTableau(card, tableau[t])) {
                return {
                    cardId: card.id,
                    fromType: 'freecell',
                    fromIndex: i,
                    toType: 'tableau',
                    toIndex: t,
                    description: `Move ${formatCardLabel(card)} from Free Cell to column ${t + 1}`
                };
            }
        }
    }

    // 3. Move a valid Tableau stack onto an occupied Tableau pile (avoid redundant swaps)
    for (let fromIndex = 0; fromIndex < tableau.length; fromIndex++) {
        const sourcePile = tableau[fromIndex];
        if (!sourcePile.length) continue;

        for (let startIndex = 0; startIndex < sourcePile.length; startIndex++) {
            const stack = sourcePile.slice(startIndex);
            if (!isValidTableauStack(stack)) continue;

            // Skip breaking an already-ordered stack unless moving the whole ordered run
            if (startIndex > 0) {
                const parentCard = sourcePile[startIndex - 1];
                if (
                    getCardColor(parentCard.suit) !== getCardColor(stack[0].suit) &&
                    getRankValue(parentCard.rank) === getRankValue(stack[0].rank) + 1
                ) {
                    continue;
                }
            }

            for (let toIndex = 0; toIndex < tableau.length; toIndex++) {
                if (toIndex === fromIndex) continue;
                const targetPile = tableau[toIndex];
                if (targetPile.length === 0) continue;
                if (!canMoveToTableau(stack[0], targetPile)) continue;

                const maxMovable = getMaxMovableCards(tableau, freeCells, fromIndex, toIndex);
                if (stack.length <= maxMovable) {
                    return {
                        cardId: stack[0].id,
                        fromType: 'tableau',
                        fromIndex,
                        toType: 'tableau',
                        toIndex,
                        description: `Move ${formatCardLabel(stack[0])} to column ${toIndex + 1}`
                    };
                }
            }
        }
    }

    // 4. Move a Tableau stack with buried cards to an empty Tableau column
    const emptyColIndex = tableau.findIndex(pile => pile.length === 0);
    if (emptyColIndex !== -1) {
        for (let fromIndex = 0; fromIndex < tableau.length; fromIndex++) {
            const sourcePile = tableau[fromIndex];
            if (sourcePile.length <= 1) continue;
            for (let startIndex = 1; startIndex < sourcePile.length; startIndex++) {
                const stack = sourcePile.slice(startIndex);
                if (!isValidTableauStack(stack)) continue;
                const maxMovable = getMaxMovableCards(tableau, freeCells, fromIndex, emptyColIndex);
                if (stack.length <= maxMovable) {
                    return {
                        cardId: stack[0].id,
                        fromType: 'tableau',
                        fromIndex,
                        toType: 'tableau',
                        toIndex: emptyColIndex,
                        description: `Move ${formatCardLabel(stack[0])} to empty column ${emptyColIndex + 1}`
                    };
                }
            }
        }

        // Or move from FreeCell to empty column
        for (let i = 0; i < freeCells.length; i++) {
            const card = freeCells[i];
            if (card) {
                return {
                    cardId: card.id,
                    fromType: 'freecell',
                    fromIndex: i,
                    toType: 'tableau',
                    toIndex: emptyColIndex,
                    description: `Move ${formatCardLabel(card)} to empty column ${emptyColIndex + 1}`
                };
            }
        }
    }

    // 5. Move top Tableau card to an empty FreeCell
    const emptyFreeCellIndex = freeCells.findIndex(c => c === null);
    if (emptyFreeCellIndex !== -1) {
        for (let fromIndex = 0; fromIndex < tableau.length; fromIndex++) {
            const sourcePile = tableau[fromIndex];
            if (!sourcePile.length) continue;
            const card = sourcePile[sourcePile.length - 1];
            return {
                cardId: card.id,
                fromType: 'tableau',
                fromIndex,
                toType: 'freecell',
                toIndex: emptyFreeCellIndex,
                description: `Move ${formatCardLabel(card)} to Free Cell ${emptyFreeCellIndex + 1}`
            };
        }
    }

    return null;
};
