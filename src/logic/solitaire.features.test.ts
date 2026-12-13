import { describe, expect, it } from 'vitest';
import type { Card, Suit } from './types';
import { getDailyDealNumber } from './deck';
import {
    initializeGame,
    isSafeToAutoFoundation,
    applySafeAutoFoundations,
    findHintMove
} from './solitaire';
import { useGameStore } from '../store/gameStore';

const makeCard = (id: string, rank: Card['rank'], suit: Suit): Card => ({
    id,
    rank,
    suit,
    faceUp: true
});

describe('FreeCell enhanced gameplay logic', () => {
    it('produces deterministic identical layouts for numbered deals', () => {
        const dealA = initializeGame(undefined, 11982);
        const dealB = initializeGame(undefined, 11982);

        expect(dealA.dealNumber).toBe(11982);
        expect(dealA.dealOrder).toEqual(dealB.dealOrder);
        expect(dealA.tableau.map(p => p.map(c => c.id))).toEqual(
            dealB.tableau.map(p => p.map(c => c.id))
        );
    });

    it('generates deterministic daily deal numbers from dates', () => {
        const d = new Date(2026, 11, 13); // 2026-12-13
        expect(getDailyDealNumber(d)).toBe(20261213);
    });

    it('only auto-sends safe cards to foundations', () => {
        const foundations = {
            hearts: [makeCard('ah', 'A', 'hearts'), makeCard('2h', '2', 'hearts')],
            diamonds: [makeCard('ad', 'A', 'diamonds')],
            clubs: [makeCard('ac', 'A', 'clubs')],
            spades: [] as Card[]
        };

        // 2 of diamonds is always safe
        expect(isSafeToAutoFoundation(makeCard('2d', '2', 'diamonds'), foundations)).toBe(true);
        // 3 of hearts is NOT safe yet because spades foundation is at 0 (< 2)
        expect(isSafeToAutoFoundation(makeCard('3h', '3', 'hearts'), foundations)).toBe(false);

        const safeFoundations = {
            ...foundations,
            clubs: [makeCard('ac', 'A', 'clubs'), makeCard('2c', '2', 'clubs')],
            spades: [makeCard('as', 'A', 'spades'), makeCard('2s', '2', 'spades')]
        };
        expect(isSafeToAutoFoundation(makeCard('3h', '3', 'hearts'), safeFoundations)).toBe(true);
    });

    it('cascades safe auto-foundation moves from tableau and freecells', () => {
        const tableau: Card[][] = [
            [makeCard('2h', '2', 'hearts'), makeCard('ah', 'A', 'hearts')],
            [], [], [], [], [], [], []
        ];
        const freeCells: (Card | null)[] = [makeCard('as', 'A', 'spades'), null, null, null];
        const foundations = { hearts: [], diamonds: [], clubs: [], spades: [] };

        const result = applySafeAutoFoundations(tableau, freeCells, foundations);
        expect(result.movedCount).toBe(3);
        expect(result.foundations.hearts.map(c => c.id)).toEqual(['ah', '2h']);
        expect(result.foundations.spades.map(c => c.id)).toEqual(['as']);
        expect(result.tableau[0]).toEqual([]);
        expect(result.freeCells[0]).toBeNull();
    });

    it('finds a foundation hint before tableau/freecell hints', () => {
        const tableau: Card[][] = [
            [makeCard('7h', '7', 'hearts')],
            [makeCard('ah', 'A', 'hearts')],
            [], [], [], [], [], []
        ];
        const freeCells: (Card | null)[] = [null, null, null, null];
        const foundations = { hearts: [], diamonds: [], clubs: [], spades: [] };

        const hint = findHintMove(tableau, freeCells, foundations);
        expect(hint).not.toBeNull();
        expect(hint?.cardId).toBe('ah');
        expect(hint?.toType).toBe('foundation');
    });

    it('supports undo and redo in gameStore', () => {
        useGameStore.setState({
            tableau: [
                [makeCard('7h', '7', 'hearts')],
                [makeCard('8s', '8', 'spades')],
                [], [], [], [], [], []
            ],
            freeCells: [null, null, null, null],
            foundations: { hearts: [], diamonds: [], clubs: [], spades: [] },
            moves: 0,
            isWon: false,
            isStuck: false,
            moveHistory: [],
            redoHistory: [],
            hasRecordedPlay: false
        });

        useGameStore.getState().moveCardToTableau(makeCard('7h', '7', 'hearts'), 1, 'tableau', 0);
        expect(useGameStore.getState().moves).toBe(1);
        expect(useGameStore.getState().tableau[1].map(c => c.id)).toEqual(['8s', '7h']);

        useGameStore.getState().undoMove();
        expect(useGameStore.getState().moves).toBe(0);
        expect(useGameStore.getState().tableau[0].map(c => c.id)).toEqual(['7h']);
        expect(useGameStore.getState().redoHistory.length).toBe(1);

        useGameStore.getState().redoMove();
        expect(useGameStore.getState().moves).toBe(1);
        expect(useGameStore.getState().tableau[1].map(c => c.id)).toEqual(['8s', '7h']);
    });
});
