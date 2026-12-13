import type { Card, Rank, Suit } from './types';

export const SUITS: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
export const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const getCardColor = (suit: Suit): 'red' | 'black' => {
    return suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
};

export const getRankValue = (rank: Rank): number => {
    switch (rank) {
        case 'A': return 1;
        case 'J': return 11;
        case 'Q': return 12;
        case 'K': return 13;
        default: return parseInt(rank);
    }
};

export const createDeck = (): Card[] => {
    const deck: Card[] = [];
    SUITS.forEach(suit => {
        RANKS.forEach(rank => {
            deck.push({
                id: `${rank}-${suit}`,
                suit,
                rank,
                faceUp: false,
            });
        });
    });
    return deck;
};

const createSeededRandom = (seed: number): (() => number) => {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export const getDailyDealNumber = (date: Date = new Date()): number => {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return year * 10000 + month * 100 + day;
};

export const getRandomDealNumber = (): number => {
    return Math.floor(Math.random() * 999999) + 1;
};

export const shuffleDeck = (deck: Card[], seed?: number | null): Card[] => {
    const newDeck = [...deck];
    const rand = typeof seed === 'number' ? createSeededRandom(seed) : Math.random;
    for (let i = newDeck.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
    }
    return newDeck;
};
