import { create } from 'zustand';
import type { GameState, Card, GameSettings, HintMove } from '../logic/types';
import { getDailyDealNumber } from '../logic/deck';
import {
    initializeGame,
    canMoveToFoundation,
    canMoveToTableau,
    canMoveToFreeCell,
    checkWinCondition,
    getMaxMovableCards,
    isValidTableauStack,
    hasAvailableMoves,
    findAutoMoveDestination,
    applySafeAutoFoundations,
    findHintMove
} from '../logic/solitaire';
import {
    playCardMoveSound,
    playFoundationSound,
    playUndoSound,
    playHintSound,
    playWinSound
} from '../logic/sound';

export interface GameStats {
    gamesPlayed: number;
    gamesWon: number;
    currentStreak: number;
    bestStreak: number;
    bestTimeSeconds: number | null;
    fewestMoves: number | null;
    totalWinTimeSeconds: number;
    totalWinMoves: number;
}

const DEVICE_ID_KEY = 'freecell_device_id';
const LEGACY_STATS_KEY = 'freecell_stats';
const STATS_STORAGE_PREFIX = 'freecell_stats_';
const SETTINGS_STORAGE_PREFIX = 'freecell_settings_v2_';
const LEGACY_SETTINGS_PREFIX = 'freecell_settings_';
const SAVED_GAME_PREFIX = 'freecell_saved_game_';
const MAX_PERSISTED_HISTORY = 100;

const defaultStats: GameStats = {
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestTimeSeconds: null,
    fewestMoves: null,
    totalWinTimeSeconds: 0,
    totalWinMoves: 0
};

const defaultSettings: GameSettings = {
    autoFoundation: false,
    soundEnabled: true,
    showTimer: true,
    theme: 'green'
};

interface MoveSnapshot {
    tableau: Card[][];
    freeCells: (Card | null)[];
    foundations: GameState['foundations'];
    moves: number;
    isWon: boolean;
    isStuck: boolean;
}

interface PersistedGame {
    tableau: Card[][];
    freeCells: (Card | null)[];
    foundations: GameState['foundations'];
    moves: number;
    elapsedSeconds: number;
    isWon: boolean;
    isStuck: boolean;
    dealOrder: string[];
    dealNumber: number | null;
    isDailyChallenge: boolean;
    hasRecordedPlay: boolean;
    moveHistory: MoveSnapshot[];
}

const getDeviceLabel = (): string => {
    if (typeof navigator === 'undefined') return 'Unknown';
    const ua = navigator.userAgent ?? '';
    return /Mobi|Android|iPhone|iPad|iPod/i.test(ua) ? 'Mobile' : 'Desktop';
};

const getDeviceId = (): string => {
    if (typeof window === 'undefined') return 'server';
    try {
        const existing = window.localStorage.getItem(DEVICE_ID_KEY);
        if (existing) return existing;
        const generated = typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `device-${Math.random().toString(36).slice(2, 10)}`;
        window.localStorage.setItem(DEVICE_ID_KEY, generated);
        return generated;
    } catch {
        return 'unknown';
    }
};

const deviceId = getDeviceId();
const deviceLabel = getDeviceLabel();
const STATS_STORAGE_KEY = `${STATS_STORAGE_PREFIX}${deviceId}`;
const SETTINGS_STORAGE_KEY = `${SETTINGS_STORAGE_PREFIX}${deviceId}`;
const LEGACY_SETTINGS_KEY = `${LEGACY_SETTINGS_PREFIX}${deviceId}`;
const SAVED_GAME_KEY = `${SAVED_GAME_PREFIX}${deviceId}`;

const loadStats = (): GameStats => {
    if (typeof window === 'undefined') return defaultStats;
    try {
        const raw = window.localStorage.getItem(STATS_STORAGE_KEY)
            ?? window.localStorage.getItem(LEGACY_STATS_KEY);
        if (!raw) return defaultStats;
        const parsed = JSON.parse(raw) as Partial<GameStats>;
        return {
            gamesPlayed: typeof parsed.gamesPlayed === 'number' ? parsed.gamesPlayed : 0,
            gamesWon: typeof parsed.gamesWon === 'number' ? parsed.gamesWon : 0,
            currentStreak: typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
            bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
            bestTimeSeconds: typeof parsed.bestTimeSeconds === 'number' ? parsed.bestTimeSeconds : null,
            fewestMoves: typeof parsed.fewestMoves === 'number' ? parsed.fewestMoves : null,
            totalWinTimeSeconds: typeof parsed.totalWinTimeSeconds === 'number' ? parsed.totalWinTimeSeconds : 0,
            totalWinMoves: typeof parsed.totalWinMoves === 'number' ? parsed.totalWinMoves : 0
        };
    } catch {
        return defaultStats;
    }
};

const saveStats = (stats: GameStats) => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    } catch {
        // Ignore storage quota errors
    }
};

const loadSettings = (): GameSettings => {
    if (typeof window === 'undefined') return defaultSettings;
    try {
        const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (!raw) {
            const legacyRaw = window.localStorage.getItem(LEGACY_SETTINGS_KEY);
            if (!legacyRaw) return defaultSettings;
            const legacy = JSON.parse(legacyRaw) as Partial<GameSettings>;
            const theme = legacy.theme === 'green' || legacy.theme === 'dark' || legacy.theme === 'blue'
                ? legacy.theme
                : defaultSettings.theme;
            return {
                autoFoundation: false, // Default off; user can opt in via Settings
                soundEnabled: typeof legacy.soundEnabled === 'boolean' ? legacy.soundEnabled : defaultSettings.soundEnabled,
                showTimer: typeof legacy.showTimer === 'boolean' ? legacy.showTimer : defaultSettings.showTimer,
                theme
            };
        }
        const parsed = JSON.parse(raw) as Partial<GameSettings>;
        const theme = parsed.theme === 'green' || parsed.theme === 'dark' || parsed.theme === 'blue'
            ? parsed.theme
            : defaultSettings.theme;
        return {
            autoFoundation: typeof parsed.autoFoundation === 'boolean' ? parsed.autoFoundation : defaultSettings.autoFoundation,
            soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : defaultSettings.soundEnabled,
            showTimer: typeof parsed.showTimer === 'boolean' ? parsed.showTimer : defaultSettings.showTimer,
            theme
        };
    } catch {
        return defaultSettings;
    }
};

const saveSettings = (settings: GameSettings) => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Ignore storage errors
    }
};

const isValidSavedGame = (data: unknown): data is PersistedGame => {
    if (!data || typeof data !== 'object') return false;
    const candidate = data as Partial<PersistedGame>;
    if (!Array.isArray(candidate.tableau) || candidate.tableau.length !== 8) return false;
    if (!Array.isArray(candidate.freeCells) || candidate.freeCells.length !== 4) return false;
    if (!candidate.foundations || typeof candidate.foundations !== 'object') return false;
    const f = candidate.foundations;
    if (!Array.isArray(f.hearts) || !Array.isArray(f.diamonds) || !Array.isArray(f.clubs) || !Array.isArray(f.spades)) {
        return false;
    }
    const totalCards = candidate.tableau.reduce((s, p) => s + p.length, 0)
        + candidate.freeCells.filter(Boolean).length
        + f.hearts.length + f.diamonds.length + f.clubs.length + f.spades.length;
    return totalCards === 52 && !candidate.isWon;
};

const loadSavedGame = (): (GameState & { hasRecordedPlay: boolean; moveHistory: MoveSnapshot[] }) | null => {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(SAVED_GAME_KEY);
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        if (!isValidSavedGame(parsed)) return null;
        return {
            stock: [],
            waste: [],
            tableau: parsed.tableau,
            freeCells: parsed.freeCells,
            foundations: parsed.foundations,
            score: 0,
            moves: typeof parsed.moves === 'number' ? parsed.moves : 0,
            elapsedSeconds: typeof parsed.elapsedSeconds === 'number' ? parsed.elapsedSeconds : 0,
            startTime: Date.now() - (typeof parsed.elapsedSeconds === 'number' ? parsed.elapsedSeconds : 0) * 1000,
            isWon: false,
            isStuck: Boolean(parsed.isStuck),
            dealOrder: Array.isArray(parsed.dealOrder) ? parsed.dealOrder : [],
            dealNumber: typeof parsed.dealNumber === 'number' ? parsed.dealNumber : null,
            isDailyChallenge: Boolean(parsed.isDailyChallenge),
            hasRecordedPlay: Boolean(parsed.hasRecordedPlay),
            moveHistory: Array.isArray(parsed.moveHistory) ? parsed.moveHistory.slice(-MAX_PERSISTED_HISTORY) : []
        };
    } catch {
        return null;
    }
};

const saveActiveGame = (state: {
    tableau: Card[][];
    freeCells: (Card | null)[];
    foundations: GameState['foundations'];
    moves: number;
    elapsedSeconds: number;
    isWon: boolean;
    isStuck: boolean;
    dealOrder: string[];
    dealNumber: number | null;
    isDailyChallenge: boolean;
    hasRecordedPlay: boolean;
    moveHistory: MoveSnapshot[];
}) => {
    if (typeof window === 'undefined') return;
    try {
        if (state.isWon) {
            window.localStorage.removeItem(SAVED_GAME_KEY);
            return;
        }
        const payload: PersistedGame = {
            tableau: state.tableau,
            freeCells: state.freeCells,
            foundations: state.foundations,
            moves: state.moves,
            elapsedSeconds: state.elapsedSeconds,
            isWon: state.isWon,
            isStuck: state.isStuck,
            dealOrder: state.dealOrder,
            dealNumber: state.dealNumber,
            isDailyChallenge: state.isDailyChallenge,
            hasRecordedPlay: state.hasRecordedPlay,
            moveHistory: state.moveHistory.slice(-MAX_PERSISTED_HISTORY)
        };
        window.localStorage.setItem(SAVED_GAME_KEY, JSON.stringify(payload));
    } catch {
        // Ignore storage quota errors
    }
};

const createSnapshot = (state: GameStore): MoveSnapshot => ({
    tableau: state.tableau.map(pile => [...pile]),
    freeCells: [...state.freeCells],
    foundations: {
        hearts: [...state.foundations.hearts],
        diamonds: [...state.foundations.diamonds],
        clubs: [...state.foundations.clubs],
        spades: [...state.foundations.spades]
    },
    moves: state.moves,
    isWon: state.isWon,
    isStuck: state.isStuck
});

interface GameStore extends GameState {
    stats: GameStats;
    settings: GameSettings;
    deviceLabel: string;
    hasRecordedPlay: boolean;
    moveHistory: MoveSnapshot[];
    redoHistory: MoveSnapshot[];
    activeHint: HintMove | null;
    resetGame: () => void;
    dealSameCards: () => void;
    startDealNumber: (dealNumber: number, isDaily?: boolean) => void;
    startDailyChallenge: () => void;
    drawCard: () => void; // No-op in FreeCell
    moveCardToFoundation: (card: Card, fromPileType: 'tableau' | 'freecell', fromPileIndex?: number) => void;
    moveCardToTableau: (card: Card, toPileIndex: number, fromPileType: 'tableau' | 'freecell' | 'foundation', fromPileIndex?: number) => void;
    moveCardToFreeCell: (card: Card, toFreeCellIndex: number, fromPileType: 'tableau' | 'freecell', fromPileIndex?: number) => void;
    attemptMoveToFoundation: (cardId: string) => void;
    autoStack: () => void;
    autoMoveCard: (cardId: string) => void;
    undoMove: () => void;
    redoMove: () => void;
    requestHint: () => void;
    clearHint: () => void;
    updateSettings: (partial: Partial<GameSettings>) => void;
    resetStats: () => void;
    setElapsedSeconds: (seconds: number) => void;
}

const finalizeMove = (
    state: GameStore,
    tableau: Card[][],
    freeCells: (Card | null)[],
    foundations: GameState['foundations'],
    baseMoves: number,
    options: { skipAutoFoundation?: boolean; toFoundation?: boolean } = {}
) => {
    let finalTableau = tableau;
    let finalFreeCells = freeCells;
    let finalFoundations = foundations;
    let finalMoves = baseMoves;
    let autoMovedCount = 0;

    if (!options.skipAutoFoundation && state.settings.autoFoundation) {
        const autoResult = applySafeAutoFoundations(finalTableau, finalFreeCells, finalFoundations);
        finalTableau = autoResult.tableau;
        finalFreeCells = autoResult.freeCells;
        finalFoundations = autoResult.foundations;
        autoMovedCount = autoResult.movedCount;
        finalMoves += autoMovedCount;
    }

    const isWon = checkWinCondition(finalFoundations);
    const isStuck = !isWon && !hasAvailableMoves(finalTableau, finalFreeCells, finalFoundations);
    const elapsedSeconds = state.startTime
        ? Math.max(state.elapsedSeconds, Math.floor((Date.now() - state.startTime) / 1000))
        : state.elapsedSeconds;

    let stats = state.stats;
    let hasRecordedPlay = state.hasRecordedPlay;

    if (!hasRecordedPlay) {
        hasRecordedPlay = true;
        stats = {
            ...stats,
            gamesPlayed: stats.gamesPlayed + 1
        };
        saveStats(stats);
    }

    if (isWon && !state.isWon) {
        const nextStreak = stats.currentStreak + 1;
        stats = {
            ...stats,
            gamesWon: stats.gamesWon + 1,
            currentStreak: nextStreak,
            bestStreak: Math.max(stats.bestStreak, nextStreak),
            bestTimeSeconds: stats.bestTimeSeconds === null
                ? elapsedSeconds
                : Math.min(stats.bestTimeSeconds, elapsedSeconds),
            fewestMoves: stats.fewestMoves === null
                ? finalMoves
                : Math.min(stats.fewestMoves, finalMoves),
            totalWinTimeSeconds: stats.totalWinTimeSeconds + elapsedSeconds,
            totalWinMoves: stats.totalWinMoves + finalMoves
        };
        saveStats(stats);
        playWinSound(state.settings.soundEnabled);
    } else if (options.toFoundation || autoMovedCount > 0) {
        playFoundationSound(state.settings.soundEnabled);
    } else {
        playCardMoveSound(state.settings.soundEnabled);
    }

    const moveHistory = [...state.moveHistory, createSnapshot(state)];
    const nextSlice = {
        tableau: finalTableau,
        freeCells: finalFreeCells,
        foundations: finalFoundations,
        moves: finalMoves,
        elapsedSeconds,
        isWon,
        isStuck,
        stats,
        hasRecordedPlay,
        moveHistory,
        redoHistory: [] as MoveSnapshot[],
        activeHint: null as HintMove | null
    };

    saveActiveGame({
        ...nextSlice,
        dealOrder: state.dealOrder,
        dealNumber: state.dealNumber,
        isDailyChallenge: state.isDailyChallenge
    });

    return nextSlice;
};

const resetStreakIfAbandoned = (state: GameStore): GameStats => {
    if (state.hasRecordedPlay && !state.isWon && state.stats.currentStreak > 0) {
        const updated = { ...state.stats, currentStreak: 0 };
        saveStats(updated);
        return updated;
    }
    return state.stats;
};

const savedGame = loadSavedGame();
const initialGame = savedGame ?? {
    ...initializeGame(),
    hasRecordedPlay: false,
    moveHistory: []
};
const initialStats = loadStats();
const initialSettings = loadSettings();

export const useGameStore = create<GameStore>()((set) => ({
    ...initialGame,
    stats: initialStats,
    settings: initialSettings,
    deviceLabel,
    redoHistory: [],
    activeHint: null,

    resetGame: () => set((state) => {
        const nextStats = resetStreakIfAbandoned(state);
        const fresh = initializeGame();
        const next = {
            ...fresh,
            stats: nextStats,
            hasRecordedPlay: false,
            moveHistory: [] as MoveSnapshot[],
            redoHistory: [] as MoveSnapshot[],
            activeHint: null as HintMove | null
        };
        saveActiveGame(next);
        return next;
    }),

    dealSameCards: () => set((state) => {
        const nextStats = resetStreakIfAbandoned(state);
        const fresh = initializeGame(state.dealOrder, state.dealNumber, state.isDailyChallenge);
        const next = {
            ...fresh,
            dealNumber: state.dealNumber,
            isDailyChallenge: state.isDailyChallenge,
            stats: nextStats,
            hasRecordedPlay: false,
            moveHistory: [] as MoveSnapshot[],
            redoHistory: [] as MoveSnapshot[],
            activeHint: null as HintMove | null
        };
        saveActiveGame(next);
        return next;
    }),

    startDealNumber: (dealNumber: number, isDaily = false) => set((state) => {
        const normalized = Math.max(1, Math.min(99999999, Math.floor(dealNumber)));
        const nextStats = resetStreakIfAbandoned(state);
        const fresh = initializeGame(undefined, normalized, isDaily);
        const next = {
            ...fresh,
            stats: nextStats,
            hasRecordedPlay: false,
            moveHistory: [] as MoveSnapshot[],
            redoHistory: [] as MoveSnapshot[],
            activeHint: null as HintMove | null
        };
        saveActiveGame(next);
        return next;
    }),

    startDailyChallenge: () => set((state) => {
        const dailyDeal = getDailyDealNumber();
        const nextStats = resetStreakIfAbandoned(state);
        const fresh = initializeGame(undefined, dailyDeal, true);
        const next = {
            ...fresh,
            stats: nextStats,
            hasRecordedPlay: false,
            moveHistory: [] as MoveSnapshot[],
            redoHistory: [] as MoveSnapshot[],
            activeHint: null as HintMove | null
        };
        saveActiveGame(next);
        return next;
    }),

    drawCard: () => { }, // No-op

    moveCardToFoundation: (card, fromPileType, fromPileIndex) => set((state) => {
        const { foundations, tableau, freeCells } = state;
        const targetPile = foundations[card.suit];

        if (!canMoveToFoundation(card, targetPile)) return state;

        const newTableau = tableau.map(pile => [...pile]);
        const newFreeCells = [...freeCells];

        if (fromPileType === 'tableau' && typeof fromPileIndex === 'number') {
            const sourcePile = newTableau[fromPileIndex];
            if (!sourcePile.length || sourcePile[sourcePile.length - 1].id !== card.id) return state;
            newTableau[fromPileIndex] = sourcePile.slice(0, -1);
        } else if (fromPileType === 'freecell' && typeof fromPileIndex === 'number') {
            if (newFreeCells[fromPileIndex]?.id !== card.id) return state;
            newFreeCells[fromPileIndex] = null;
        } else {
            return state;
        }

        const newFoundations = {
            ...foundations,
            [card.suit]: [...targetPile, card]
        };

        return finalizeMove(state, newTableau, newFreeCells, newFoundations, state.moves + 1, {
            toFoundation: true
        });
    }),

    moveCardToTableau: (card, toPileIndex, fromPileType, fromPileIndex) => set((state) => {
        const { tableau, freeCells, foundations } = state;
        const targetPile = tableau[toPileIndex];

        if (!canMoveToTableau(card, targetPile)) return state;

        const newTableau = tableau.map(pile => [...pile]);
        const newFreeCells = [...freeCells];
        const newFoundations = { ...foundations };
        let cardsToMove: Card[] = [card];

        if (fromPileType === 'tableau' && typeof fromPileIndex === 'number') {
            if (fromPileIndex === toPileIndex) return state;
            const sourcePile = newTableau[fromPileIndex];
            const cardIndex = sourcePile.findIndex(c => c.id === card.id);
            if (cardIndex === -1) return state;

            cardsToMove = sourcePile.slice(cardIndex);
            if (!isValidTableauStack(cardsToMove)) return state;
            const maxMovable = getMaxMovableCards(newTableau, newFreeCells, fromPileIndex, toPileIndex);
            if (cardsToMove.length > maxMovable) return state;
            newTableau[fromPileIndex] = sourcePile.slice(0, cardIndex);
        } else if (fromPileType === 'freecell' && typeof fromPileIndex === 'number') {
            if (newFreeCells[fromPileIndex]?.id !== card.id) return state;
            newFreeCells[fromPileIndex] = null;
        } else if (fromPileType === 'foundation') {
            const foundationPile = newFoundations[card.suit];
            if (!foundationPile.length || foundationPile[foundationPile.length - 1].id !== card.id) return state;
            newFoundations[card.suit] = foundationPile.slice(0, -1);
        } else {
            return state;
        }

        newTableau[toPileIndex] = [...newTableau[toPileIndex], ...cardsToMove];

        return finalizeMove(state, newTableau, newFreeCells, newFoundations, state.moves + 1, {
            skipAutoFoundation: fromPileType === 'foundation'
        });
    }),

    moveCardToFreeCell: (card, toFreeCellIndex, fromPileType, fromPileIndex) => set((state) => {
        const { tableau, freeCells } = state;

        if (!canMoveToFreeCell(freeCells, toFreeCellIndex)) return state;

        const newTableau = tableau.map(pile => [...pile]);
        const newFreeCells = [...freeCells];

        if (fromPileType === 'tableau' && typeof fromPileIndex === 'number') {
            const sourcePile = newTableau[fromPileIndex];
            if (!sourcePile.length || sourcePile[sourcePile.length - 1].id !== card.id) return state;
            newTableau[fromPileIndex] = sourcePile.slice(0, -1);
        } else if (fromPileType === 'freecell' && typeof fromPileIndex === 'number') {
            if (newFreeCells[fromPileIndex]?.id !== card.id) return state;
            newFreeCells[fromPileIndex] = null;
        } else {
            return state;
        }

        newFreeCells[toFreeCellIndex] = card;

        return finalizeMove(state, newTableau, newFreeCells, state.foundations, state.moves + 1);
    }),

    attemptMoveToFoundation: (cardId: string) => set((state) => {
        const { tableau, freeCells, foundations } = state;

        let card: Card | undefined;
        let fromPileType: 'tableau' | 'freecell' | undefined;
        let fromPileIndex: number | undefined;

        for (let i = 0; i < tableau.length; i++) {
            const found = tableau[i].find(c => c.id === cardId);
            if (found) {
                card = found;
                fromPileType = 'tableau';
                fromPileIndex = i;
                if (tableau[i][tableau[i].length - 1].id !== cardId) return state;
                break;
            }
        }

        if (!card) {
            const index = freeCells.findIndex(c => c?.id === cardId);
            if (index !== -1) {
                card = freeCells[index]!;
                fromPileType = 'freecell';
                fromPileIndex = index;
            }
        }

        if (!card || !fromPileType || fromPileIndex === undefined) return state;

        const currentFoundation = foundations[card.suit];
        if (!canMoveToFoundation(card, currentFoundation)) return state;

        const newTableau = tableau.map(pile => [...pile]);
        const newFreeCells = [...freeCells];

        if (fromPileType === 'tableau') {
            newTableau[fromPileIndex] = newTableau[fromPileIndex].slice(0, -1);
        } else {
            newFreeCells[fromPileIndex] = null;
        }

        const newFoundations = {
            ...foundations,
            [card.suit]: [...currentFoundation, card]
        };

        return finalizeMove(state, newTableau, newFreeCells, newFoundations, state.moves + 1, {
            toFoundation: true
        });
    }),

    autoStack: () => set((state) => {
        if (state.isWon) return state;

        const newTableau = state.tableau.map(pile => [...pile]);
        const newFreeCells = [...state.freeCells];
        let newFoundations = {
            hearts: [...state.foundations.hearts],
            diamonds: [...state.foundations.diamonds],
            clubs: [...state.foundations.clubs],
            spades: [...state.foundations.spades]
        };
        let newMoves = state.moves;

        const moveCard = (card: Card, fromPile: 'tableau' | 'freecell', fromIndex: number) => {
            const targetPile = newFoundations[card.suit];
            if (!canMoveToFoundation(card, targetPile)) return false;

            if (fromPile === 'tableau') {
                const sourcePile = newTableau[fromIndex];
                if (!sourcePile.length || sourcePile[sourcePile.length - 1].id !== card.id) return false;
                newTableau[fromIndex] = sourcePile.slice(0, -1);
            } else {
                if (newFreeCells[fromIndex]?.id !== card.id) return false;
                newFreeCells[fromIndex] = null;
            }

            newFoundations = {
                ...newFoundations,
                [card.suit]: [...targetPile, card]
            };
            newMoves += 1;
            return true;
        };

        let moved = true;
        while (moved) {
            moved = false;

            for (let i = 0; i < newFreeCells.length; i++) {
                const card = newFreeCells[i];
                if (card && moveCard(card, 'freecell', i)) moved = true;
            }

            for (let i = 0; i < newTableau.length; i++) {
                const pile = newTableau[i];
                if (!pile.length) continue;
                const card = pile[pile.length - 1];
                if (moveCard(card, 'tableau', i)) moved = true;
            }
        }

        if (newMoves === state.moves) return state;

        return finalizeMove(state, newTableau, newFreeCells, newFoundations, newMoves, {
            skipAutoFoundation: true,
            toFoundation: true
        });
    }),

    autoMoveCard: (cardId: string) => set((state) => {
        const { tableau, freeCells, foundations } = state;

        let card: Card | undefined;
        let sourcePileType: 'tableau' | 'freecell' | undefined;
        let sourcePileIndex: number | undefined;
        let cardIndex: number | undefined;
        let sourcePile: Card[] = [];

        for (let i = 0; i < tableau.length; i++) {
            const idx = tableau[i].findIndex(c => c.id === cardId);
            if (idx !== -1) {
                card = tableau[i][idx];
                sourcePileType = 'tableau';
                sourcePileIndex = i;
                cardIndex = idx;
                sourcePile = tableau[i];
                break;
            }
        }

        if (!card) {
            const idx = freeCells.findIndex(c => c?.id === cardId);
            if (idx !== -1 && freeCells[idx]) {
                card = freeCells[idx]!;
                sourcePileType = 'freecell';
                sourcePileIndex = idx;
                cardIndex = 0;
                sourcePile = [card];
            }
        }

        if (!card || !sourcePileType || sourcePileIndex === undefined || cardIndex === undefined) {
            return state;
        }
        const isTopTableauCard = sourcePileType !== 'tableau' || cardIndex === sourcePile.length - 1;

        const destination = findAutoMoveDestination(
            card,
            cardIndex,
            sourcePile,
            sourcePileType,
            tableau,
            freeCells,
            foundations,
            sourcePileIndex
        );

        if (destination.type === 'foundation') {
            if (!isTopTableauCard) return state;
            if (!canMoveToFoundation(card, foundations[card.suit])) return state;

            const newTableau = tableau.map(pile => [...pile]);
            const newFreeCells = [...freeCells];

            if (sourcePileType === 'tableau') {
                newTableau[sourcePileIndex] = newTableau[sourcePileIndex].slice(0, -1);
            } else {
                newFreeCells[sourcePileIndex] = null;
            }

            const newFoundations = {
                ...foundations,
                [card.suit]: [...foundations[card.suit], card]
            };

            return finalizeMove(state, newTableau, newFreeCells, newFoundations, state.moves + 1, {
                toFoundation: true
            });
        } else if (destination.type === 'tableau') {
            const targetIndex = destination.index!;
            const targetPile = tableau[targetIndex];
            const expectedTailLength = sourcePile.length - cardIndex;

            if (!canMoveToTableau(destination.cardsToMove[0], targetPile)) return state;

            const newTableau = tableau.map(pile => [...pile]);
            const newFreeCells = [...freeCells];

            if (sourcePileType === 'tableau') {
                if (sourcePileIndex === targetIndex) return state;
                if (
                    destination.cardsToMove.length !== expectedTailLength ||
                    destination.cardsToMove[0]?.id !== card.id
                ) {
                    return state;
                }
                const maxMovable = getMaxMovableCards(newTableau, newFreeCells, sourcePileIndex, targetIndex);
                if (destination.cardsToMove.length > maxMovable) return state;
                newTableau[sourcePileIndex] = newTableau[sourcePileIndex].slice(0, cardIndex);
            } else {
                newFreeCells[sourcePileIndex] = null;
            }

            newTableau[targetIndex] = [...newTableau[targetIndex], ...destination.cardsToMove];

            return finalizeMove(state, newTableau, newFreeCells, state.foundations, state.moves + 1);
        } else if (destination.type === 'freecell') {
            const cellIndex = destination.index!;

            if (!isTopTableauCard) return state;
            if (!canMoveToFreeCell(freeCells, cellIndex)) return state;

            const newTableau = tableau.map(pile => [...pile]);
            const newFreeCells = [...freeCells];

            if (sourcePileType === 'tableau') {
                newTableau[sourcePileIndex] = newTableau[sourcePileIndex].slice(0, -1);
            } else {
                newFreeCells[sourcePileIndex] = null;
            }

            newFreeCells[cellIndex] = card;

            return finalizeMove(state, newTableau, newFreeCells, state.foundations, state.moves + 1);
        }

        return state;
    }),

    undoMove: () => set((state) => {
        if (!state.moveHistory.length) return state;
        const previous = state.moveHistory[state.moveHistory.length - 1];
        const nextHistory = state.moveHistory.slice(0, -1);
        const nextRedo = [...state.redoHistory, createSnapshot(state)];
        playUndoSound(state.settings.soundEnabled);

        const next = {
            tableau: previous.tableau,
            freeCells: previous.freeCells,
            foundations: previous.foundations,
            moves: previous.moves,
            isWon: previous.isWon,
            isStuck: previous.isStuck,
            moveHistory: nextHistory,
            redoHistory: nextRedo,
            activeHint: null as HintMove | null
        };

        saveActiveGame({
            ...next,
            elapsedSeconds: state.elapsedSeconds,
            dealOrder: state.dealOrder,
            dealNumber: state.dealNumber,
            isDailyChallenge: state.isDailyChallenge,
            hasRecordedPlay: state.hasRecordedPlay
        });

        return next;
    }),

    redoMove: () => set((state) => {
        if (!state.redoHistory.length) return state;
        const nextSnap = state.redoHistory[state.redoHistory.length - 1];
        const nextRedo = state.redoHistory.slice(0, -1);
        const nextHistory = [...state.moveHistory, createSnapshot(state)];
        playCardMoveSound(state.settings.soundEnabled);

        const next = {
            tableau: nextSnap.tableau,
            freeCells: nextSnap.freeCells,
            foundations: nextSnap.foundations,
            moves: nextSnap.moves,
            isWon: nextSnap.isWon,
            isStuck: nextSnap.isStuck,
            moveHistory: nextHistory,
            redoHistory: nextRedo,
            activeHint: null as HintMove | null
        };

        saveActiveGame({
            ...next,
            elapsedSeconds: state.elapsedSeconds,
            dealOrder: state.dealOrder,
            dealNumber: state.dealNumber,
            isDailyChallenge: state.isDailyChallenge,
            hasRecordedPlay: state.hasRecordedPlay
        });

        return next;
    }),

    requestHint: () => set((state) => {
        if (state.isWon || state.isStuck) return { activeHint: null };
        const hint = findHintMove(state.tableau, state.freeCells, state.foundations);
        if (hint) {
            playHintSound(state.settings.soundEnabled);
        }
        return { activeHint: hint };
    }),

    clearHint: () => set({ activeHint: null }),

    updateSettings: (partial) => set((state) => {
        const nextSettings = { ...state.settings, ...partial };
        saveSettings(nextSettings);
        return { settings: nextSettings };
    }),

    resetStats: () => set(() => {
        saveStats(defaultStats);
        return { stats: defaultStats };
    }),

    setElapsedSeconds: (seconds: number) => set((state) => {
        if (seconds === state.elapsedSeconds) return state;
        if (seconds % 5 === 0) {
            saveActiveGame({
                tableau: state.tableau,
                freeCells: state.freeCells,
                foundations: state.foundations,
                moves: state.moves,
                elapsedSeconds: seconds,
                isWon: state.isWon,
                isStuck: state.isStuck,
                dealOrder: state.dealOrder,
                dealNumber: state.dealNumber,
                isDailyChallenge: state.isDailyChallenge,
                hasRecordedPlay: state.hasRecordedPlay,
                moveHistory: state.moveHistory
            });
        }
        return { elapsedSeconds: seconds };
    })
}));
