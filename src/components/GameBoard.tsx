import React from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { useGameStore } from '../store/gameStore';
import type { GameStats } from '../store/gameStore';
import {
    canMoveToFoundation,
    canMoveToFreeCell,
    canMoveToTableau,
    getMaxMovableCards,
    isValidTableauStack
} from '../logic/solitaire';
import { Pile } from './Pile';
import { Card } from './Card';
import type { Card as CardType, Suit } from '../logic/types';
import styles from './GameBoard.module.css';

type WinBurstCard = {
    id: string;
    imageUrl: string;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    spin: number;
    duration: number;
    delay: number;
};

type PostWinView = 'result' | 'statistics' | 'finished';

type DragInfo = {
    cards: CardType[];
    fromPileType: 'tableau' | 'freecell' | 'foundation';
    fromPileIndex?: number;
};

const SUIT_SYMBOLS: Record<Suit, string> = {
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
    spades: '♠'
};

const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
};

type StatisticsRowsProps = {
    deviceLabel: string;
    stats: GameStats;
    winRate: number;
    completedMoves?: number;
    completedTime?: string;
};

const StatisticsRows: React.FC<StatisticsRowsProps> = ({
    deviceLabel,
    stats,
    winRate,
    completedMoves,
    completedTime
}) => {
    const avgTime = stats.gamesWon > 0
        ? formatTime(Math.round(stats.totalWinTimeSeconds / stats.gamesWon))
        : '—';

    return (
        <>
            {completedMoves !== undefined && (
                <div className={styles.statsRow}>
                    <span>Final Moves</span>
                    <span>{completedMoves}</span>
                </div>
            )}
            {completedTime !== undefined && (
                <div className={styles.statsRow}>
                    <span>Final Time</span>
                    <span>{completedTime}</span>
                </div>
            )}
            <div className={styles.statsDivider} />
            <div className={styles.statsRow}>
                <span>Device</span>
                <span>{deviceLabel}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Games Played</span>
                <span>{stats.gamesPlayed}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Games Won</span>
                <span>{stats.gamesWon}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Win Rate</span>
                <span>{winRate}%</span>
            </div>
            <div className={styles.statsDivider} />
            <div className={styles.statsRow}>
                <span>Current Streak</span>
                <span>{stats.currentStreak}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Best Streak</span>
                <span>{stats.bestStreak}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Best Time</span>
                <span>{stats.bestTimeSeconds !== null ? formatTime(stats.bestTimeSeconds) : '—'}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Fewest Moves</span>
                <span>{stats.fewestMoves !== null ? stats.fewestMoves : '—'}</span>
            </div>
            <div className={styles.statsRow}>
                <span>Average Win Time</span>
                <span>{avgTime}</span>
            </div>
        </>
    );
};

type PostWinResultProps = {
    moves: number;
    completedTime: string;
    onShowStatistics: () => void;
    onDealAgain: () => void;
    onQuit: () => void;
};

export const PostWinResult: React.FC<PostWinResultProps> = ({
    moves,
    completedTime,
    onShowStatistics,
    onDealAgain,
    onQuit
}) => (
    <div className={styles.winCard}>
        <div className={styles.winTitle}>You win</div>
        <div className={styles.winText}>
            Completed in {moves} moves and {completedTime}.
        </div>
        <div className={styles.winActions}>
            <button
                type="button"
                className={`${styles.button} ${styles.secondaryButton}`}
                onClick={onShowStatistics}
            >
                Statistics
            </button>
            <button
                type="button"
                className={`${styles.button} ${styles.primaryButton}`}
                onClick={onDealAgain}
            >
                Deal Again
            </button>
            <button
                type="button"
                className={`${styles.button} ${styles.quitButton}`}
                onClick={onQuit}
            >
                Quit Game
            </button>
        </div>
    </div>
);

export const GameBoard: React.FC = () => {
    const {
        freeCells, foundations, tableau, moves, startTime, elapsedSeconds, isWon, isStuck,
        dealNumber, isDailyChallenge, stats, settings, moveHistory, redoHistory, activeHint, deviceLabel,
        moveCardToFoundation, moveCardToTableau, moveCardToFreeCell, resetGame, dealSameCards,
        startDealNumber, startDailyChallenge, attemptMoveToFoundation, autoStack, autoMoveCard,
        undoMove, redoMove, requestHint, clearHint, updateSettings, resetStats, setElapsedSeconds
    } = useGameStore();

    const [activeDrag, setActiveDrag] = React.useState<DragInfo | null>(null);
    const [isStatsOpen, setIsStatsOpen] = React.useState(false);
    const [confirmResetStats, setConfirmResetStats] = React.useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
    const [isNewGameOpen, setIsNewGameOpen] = React.useState(false);
    const [dealInput, setDealInput] = React.useState('');
    const [winBurst, setWinBurst] = React.useState<WinBurstCard[]>([]);
    const [postWinView, setPostWinView] = React.useState<PostWinView>('result');

    // Timer effect
    React.useEffect(() => {
        if (!startTime || isWon) return;
        const tick = () => {
            setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTime) / 1000)));
        };
        tick();
        const interval = window.setInterval(tick, 1000);
        return () => window.clearInterval(interval);
    }, [startTime, isWon, setElapsedSeconds]);

    // Auto-clear hint toast after 4.5s
    React.useEffect(() => {
        if (!activeHint) return;
        const timer = window.setTimeout(() => clearHint(), 4500);
        return () => window.clearTimeout(timer);
    }, [activeHint, clearHint]);

    // Keyboard shortcuts
    React.useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

            if (event.key === 'Escape') {
                setIsStatsOpen(false);
                setIsSettingsOpen(false);
                setIsNewGameOpen(false);
                setConfirmResetStats(false);
                clearHint();
                return;
            }

            if (isStatsOpen || isSettingsOpen || isNewGameOpen || isWon) return;

            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                if (event.shiftKey) {
                    redoMove();
                } else {
                    undoMove();
                }
                return;
            }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redoMove();
                return;
            }
            if (event.key.toLowerCase() === 'u') {
                undoMove();
            } else if (event.key.toLowerCase() === 'h') {
                requestHint();
            } else if (event.key === ' ') {
                event.preventDefault();
                autoStack();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isStatsOpen, isSettingsOpen, isNewGameOpen, isWon, undoMove, redoMove, requestHint, autoStack, clearHint]);

    // Win celebration
    React.useEffect(() => {
        if (!isWon) {
            setWinBurst([]);
            setPostWinView('result');
            return;
        }
        const randomBetween = (min: number, max: number) => Math.random() * (max - min) + min;
        const cards = Object.values(foundations).flat();
        const nextBurst = cards.map((card, index) => ({
            id: `${card.id}-${index}`,
            imageUrl: `/svg-cards/${card.rank}_of_${card.suit}.svg`,
            startX: randomBetween(-45, 45),
            startY: randomBetween(-30, 30),
            endX: randomBetween(-12, 12),
            endY: randomBetween(-12, 12),
            spin: randomBetween(-40, 40),
            duration: randomBetween(2.4, 3.6),
            delay: randomBetween(0, 1.6)
        }));
        setWinBurst(nextBurst);
    }, [isWon, foundations]);

    const winRate = stats.gamesPlayed
        ? Math.round((stats.gamesWon / stats.gamesPlayed) * 1000) / 10
        : 0;

    const handleNewGame = () => {
        setPostWinView('result');
        setIsNewGameOpen(false);
        resetGame();
    };

    const handleStartDealNumber = (event: React.FormEvent) => {
        event.preventDefault();
        const parsed = parseInt(dealInput.trim(), 10);
        if (!Number.isFinite(parsed) || parsed < 1) return;
        setDealInput('');
        setIsNewGameOpen(false);
        startDealNumber(parsed);
    };

    const sensors = useSensors(
        useSensor(MouseSensor, {
            activationConstraint: {
                distance: 10,
            }
        }),
        useSensor(TouchSensor, {
            activationConstraint: {
                distance: 10,
            }
        })
    );

    const locateCard = (card: CardType): DragInfo => {
        const freeCellIndex = freeCells.findIndex(c => c?.id === card.id);
        if (freeCellIndex !== -1) {
            return { cards: [card], fromPileType: 'freecell', fromPileIndex: freeCellIndex };
        }

        for (let i = 0; i < tableau.length; i++) {
            const idx = tableau[i].findIndex(c => c.id === card.id);
            if (idx !== -1) {
                const stack = tableau[i].slice(idx);
                return {
                    cards: isValidTableauStack(stack) ? stack : [card],
                    fromPileType: 'tableau',
                    fromPileIndex: i
                };
            }
        }

        return { cards: [card], fromPileType: 'foundation' };
    };

    const handleDragStart = (event: DragStartEvent) => {
        const card = event.active.data.current as CardType;
        clearHint();
        setActiveDrag(locateCard(card));
    };

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        const dragSnapshot = activeDrag;
        setActiveDrag(null);

        if (!over) return;

        const card = active.data.current as CardType;
        const overId = over.id as string;
        const { fromPileType, fromPileIndex } = dragSnapshot ?? locateCard(card);

        if (overId.startsWith('foundation-')) {
            if (fromPileType !== 'foundation') {
                moveCardToFoundation(card, fromPileType, fromPileIndex);
            }
        } else if (overId.startsWith('tableau-')) {
            const toPileIndex = parseInt(overId.split('-')[1], 10);
            moveCardToTableau(card, toPileIndex, fromPileType, fromPileIndex);
        } else if (overId.startsWith('freecell-')) {
            const toFreeCellIndex = parseInt(overId.split('-')[1], 10);
            if (fromPileType !== 'foundation') {
                moveCardToFreeCell(card, toFreeCellIndex, fromPileType, fromPileIndex);
            }
        }
    };

    const draggingCardIds = React.useMemo(() => {
        if (!activeDrag) return undefined;
        return new Set(activeDrag.cards.map(c => c.id));
    }, [activeDrag]);

    const isValidFoundationDrop = (suit: Suit): boolean => {
        if (!activeDrag || activeDrag.cards.length !== 1 || activeDrag.fromPileType === 'foundation') return false;
        const card = activeDrag.cards[0];
        return card.suit === suit && canMoveToFoundation(card, foundations[suit]);
    };

    const isValidFreeCellDrop = (index: number): boolean => {
        if (!activeDrag || activeDrag.cards.length !== 1 || activeDrag.fromPileType === 'foundation') return false;
        if (activeDrag.fromPileType === 'freecell' && activeDrag.fromPileIndex === index) return false;
        return canMoveToFreeCell(freeCells, index);
    };

    const isValidTableauDrop = (toIndex: number): boolean => {
        if (!activeDrag) return false;
        if (activeDrag.fromPileType === 'tableau' && activeDrag.fromPileIndex === toIndex) return false;
        const leadCard = activeDrag.cards[0];
        if (!canMoveToTableau(leadCard, tableau[toIndex])) return false;
        if (activeDrag.fromPileType === 'tableau' && typeof activeDrag.fromPileIndex === 'number') {
            const maxMovable = getMaxMovableCards(tableau, freeCells, activeDrag.fromPileIndex, toIndex);
            return activeDrag.cards.length <= maxMovable;
        }
        return true;
    };

    return (
        <DndContext
            sensors={sensors}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveDrag(null)}
        >
            <div className={styles.board}>
                <div className={styles.header}>
                    <div className={styles.brand}>
                        <div className={styles.titleRow}>
                            <div className={styles.title}>FreeCell</div>
                            {dealNumber !== null && (
                                <span className={styles.dealBadge}>
                                    {isDailyChallenge ? `Daily #${dealNumber}` : `Deal #${dealNumber}`}
                                </span>
                            )}
                        </div>
                        <div className={styles.meta}>
                            <div className={styles.stat}>Moves: {moves}</div>
                            {settings.showTimer && (
                                <div className={styles.stat}>Time: {formatTime(elapsedSeconds)}</div>
                            )}
                        </div>
                    </div>
                    <div className={styles.actions}>
                        <button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={requestHint}>
                            Hint
                        </button>
                        <button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={autoStack}>
                            Auto Finish
                        </button>
                        <button
                            type="button"
                            className={`${styles.button} ${styles.secondaryButton}`}
                            onClick={() => {
                                setConfirmResetStats(false);
                                setIsStatsOpen(true);
                            }}
                        >
                            Stats
                        </button>
                        <button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={() => setIsSettingsOpen(true)}>
                            Settings
                        </button>
                        <button type="button" className={`${styles.button} ${styles.primaryButton}`} onClick={() => setIsNewGameOpen(true)}>
                            New Game
                        </button>
                    </div>
                </div>

                {activeHint && (
                    <div className={styles.hintBanner} role="status">
                        <span>Hint: {activeHint.description}</span>
                        <button
                            type="button"
                            className={styles.hintDismiss}
                            onClick={clearHint}
                            aria-label="Dismiss hint"
                        >
                            ×
                        </button>
                    </div>
                )}

                <div className={styles.topArea}>
                    <div className={styles.section}>
                        <div className={styles.sectionLabel}>Foundations</div>
                        <div className={styles.foundations}>
                            {(Object.entries(foundations) as [Suit, CardType[]][]).map(([suit, cards]) => (
                                <Pile
                                    key={`foundation-${suit}`}
                                    id={`foundation-${suit}`}
                                    cards={cards}
                                    type="foundation"
                                    suitSymbol={SUIT_SYMBOLS[suit]}
                                    isValidDropTarget={isValidFoundationDrop(suit)}
                                    isHintTarget={activeHint?.toType === 'foundation' && activeHint.toSuit === suit}
                                    draggingCardIds={draggingCardIds}
                                />
                            ))}
                        </div>
                    </div>

                    <div className={styles.section}>
                        <div className={styles.sectionLabel}>Free Cells</div>
                        <div className={styles.pilesArea}>
                            {freeCells.map((card, index) => (
                                <Pile
                                    key={`freecell-${index}`}
                                    id={`freecell-${index}`}
                                    cards={card ? [card] : []}
                                    type="freecell"
                                    isValidDropTarget={isValidFreeCellDrop(index)}
                                    isHintTarget={activeHint?.toType === 'freecell' && activeHint.toIndex === index}
                                    hintCardId={activeHint?.cardId ?? null}
                                    draggingCardIds={draggingCardIds}
                                    onCardDoubleClick={(c) => attemptMoveToFoundation(c.id)}
                                    onCardSingleTap={(c) => autoMoveCard(c.id)}
                                />
                            ))}
                        </div>
                    </div>
                </div>

                <div className={styles.tableauArea}>
                    {tableau.map((cards, index) => (
                        <Pile
                            key={`tableau-${index}`}
                            id={`tableau-${index}`}
                            cards={cards}
                            type="tableau"
                            isValidDropTarget={isValidTableauDrop(index)}
                            isHintTarget={activeHint?.toType === 'tableau' && activeHint.toIndex === index}
                            hintCardId={activeHint?.cardId ?? null}
                            draggingCardIds={draggingCardIds}
                            onCardDoubleClick={(c) => attemptMoveToFoundation(c.id)}
                            onCardSingleTap={(c) => autoMoveCard(c.id)}
                        />
                    ))}
                </div>

                <div className={styles.historyControls}>
                    <button
                        type="button"
                        className={`${styles.button} ${styles.secondaryButton}`}
                        onClick={undoMove}
                        disabled={!moveHistory.length}
                        title="Undo (Ctrl+Z)"
                    >
                        Undo
                    </button>
                    <button
                        type="button"
                        className={`${styles.button} ${styles.secondaryButton}`}
                        onClick={redoMove}
                        disabled={!redoHistory.length}
                        title="Redo (Ctrl+Y)"
                    >
                        Redo
                    </button>
                </div>
            </div>

            <DragOverlay dropAnimation={null}>
                {activeDrag ? (
                    <div className={styles.dragStack}>
                        {activeDrag.cards.map((card, index) => (
                            <Card
                                key={card.id}
                                card={card}
                                style={{
                                    position: index === 0 ? 'relative' : 'absolute',
                                    top: index === 0 ? 0 : `calc(${index} * var(--stack-offset))`,
                                    left: 0,
                                    pointerEvents: 'none'
                                }}
                            />
                        ))}
                    </div>
                ) : null}
            </DragOverlay>

            {isWon && (
                <div className={styles.winOverlay}>
                    {postWinView === 'result' && winBurst.length > 0 && (
                        <div className={styles.winCelebration}>
                            {winBurst.map((card) => (
                                <div
                                    key={card.id}
                                    className={styles.winFlyingCard}
                                    style={{
                                        '--start-x': `${card.startX}vw`,
                                        '--start-y': `${card.startY}vh`,
                                        '--end-x': `${card.endX}vw`,
                                        '--end-y': `${card.endY}vh`,
                                        '--spin': `${card.spin}deg`,
                                        '--duration': `${card.duration}s`,
                                        '--delay': `${card.delay}s`,
                                        backgroundImage: `url(${card.imageUrl})`
                                    } as React.CSSProperties}
                                />
                            ))}
                        </div>
                    )}
                    {postWinView === 'result' && (
                        <PostWinResult
                            moves={moves}
                            completedTime={formatTime(elapsedSeconds)}
                            onShowStatistics={() => setPostWinView('statistics')}
                            onDealAgain={handleNewGame}
                            onQuit={() => setPostWinView('finished')}
                        />
                    )}

                    {postWinView === 'statistics' && (
                        <div className={styles.statsCard}>
                            <div className={styles.winTitle}>Game Statistics</div>
                            <StatisticsRows
                                deviceLabel={deviceLabel}
                                stats={stats}
                                winRate={winRate}
                                completedMoves={moves}
                                completedTime={formatTime(elapsedSeconds)}
                            />
                            <div className={styles.modalActions}>
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.secondaryButton}`}
                                    onClick={() => setPostWinView('result')}
                                >
                                    Back
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.quitButton}`}
                                    onClick={() => setPostWinView('finished')}
                                >
                                    Quit Game
                                </button>
                            </div>
                        </div>
                    )}

                    {postWinView === 'finished' && (
                        <div className={styles.statsCard}>
                            <div className={styles.winTitle}>Game Finished</div>
                            <div className={styles.winText}>Your completed result has been saved.</div>
                            <StatisticsRows
                                deviceLabel={deviceLabel}
                                stats={stats}
                                winRate={winRate}
                                completedMoves={moves}
                                completedTime={formatTime(elapsedSeconds)}
                            />
                            <div className={styles.modalActions}>
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.primaryButton}`}
                                    onClick={handleNewGame}
                                >
                                    Play Again
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {!isWon && isStuck && (
                <div className={styles.winOverlay}>
                    <div className={styles.winCard}>
                        <div className={styles.winTitle}>No moves left</div>
                        <div className={styles.winText}>
                            This deal is blocked. Undo a move or try again?
                        </div>
                        <div className={styles.modalActions}>
                            {moveHistory.length > 0 && (
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.secondaryButton}`}
                                    onClick={undoMove}
                                >
                                    Undo Last Move
                                </button>
                            )}
                            <button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={dealSameCards}>
                                Deal Same Cards
                            </button>
                            <button type="button" className={`${styles.button} ${styles.primaryButton}`} onClick={resetGame}>
                                New Game
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {isNewGameOpen && (
                <div className={styles.winOverlay} onClick={() => setIsNewGameOpen(false)}>
                    <div className={styles.statsCard} onClick={(event) => event.stopPropagation()}>
                        <div className={styles.winTitle}>New Game</div>
                        <div className={styles.modalStack}>
                            <button
                                type="button"
                                className={`${styles.button} ${styles.primaryButton}`}
                                onClick={handleNewGame}
                            >
                                Random Deal
                            </button>
                            <button
                                type="button"
                                className={`${styles.button} ${styles.secondaryButton}`}
                                onClick={() => {
                                    setIsNewGameOpen(false);
                                    startDailyChallenge();
                                }}
                            >
                                Today&apos;s Daily Challenge
                            </button>
                            <button
                                type="button"
                                className={`${styles.button} ${styles.secondaryButton}`}
                                onClick={() => {
                                    setIsNewGameOpen(false);
                                    dealSameCards();
                                }}
                            >
                                Restart Current Deal
                            </button>
                            <div className={styles.statsDivider} />
                            <form className={styles.dealForm} onSubmit={handleStartDealNumber}>
                                <input
                                    type="number"
                                    min={1}
                                    max={99999999}
                                    placeholder="Enter deal # (e.g. 11982)"
                                    value={dealInput}
                                    onChange={(e) => setDealInput(e.target.value)}
                                    className={styles.dealInput}
                                />
                                <button
                                    type="submit"
                                    className={`${styles.button} ${styles.secondaryButton}`}
                                    disabled={!dealInput.trim()}
                                >
                                    Play #
                                </button>
                            </form>
                        </div>
                        <div className={styles.modalActions}>
                            <button type="button" className={`${styles.button} ${styles.quitButton}`} onClick={() => setIsNewGameOpen(false)}>
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {isSettingsOpen && (
                <div className={styles.winOverlay} onClick={() => setIsSettingsOpen(false)}>
                    <div className={styles.statsCard} onClick={(event) => event.stopPropagation()}>
                        <div className={styles.winTitle}>Settings &amp; Rules</div>
                        <label className={styles.settingRow}>
                            <span>Auto-send safe cards to Foundations</span>
                            <input
                                type="checkbox"
                                checked={settings.autoFoundation}
                                onChange={(e) => updateSettings({ autoFoundation: e.target.checked })}
                            />
                        </label>
                        <label className={styles.settingRow}>
                            <span>Sound effects</span>
                            <input
                                type="checkbox"
                                checked={settings.soundEnabled}
                                onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
                            />
                        </label>
                        <label className={styles.settingRow}>
                            <span>Show timer</span>
                            <input
                                type="checkbox"
                                checked={settings.showTimer}
                                onChange={(e) => updateSettings({ showTimer: e.target.checked })}
                            />
                        </label>
                        <div className={styles.statsDivider} />
                        <div className={styles.rulesSection}>
                            <div className={styles.rulesHeading}>How to Play</div>
                            <p className={styles.rulesText}>
                                Build all four Foundations up by suit from Ace to King. Stack Tableau columns in
                                alternating colors descending. Use the 4 Free Cells as temporary holding spots —
                                more open Free Cells and empty columns let you move larger stacks at once.
                            </p>
                            <div className={styles.rulesHeading}>Controls &amp; Shortcuts</div>
                            <p className={styles.rulesText}>
                                Tap a card to auto-move, double-tap to send to Foundation, or drag stacks.
                                Desktop: <strong>Ctrl+Z</strong> Undo · <strong>Ctrl+Y</strong> Redo ·{' '}
                                <strong>H</strong> Hint · <strong>Space</strong> Auto Finish.
                            </p>
                        </div>
                        <div className={styles.modalActions}>
                            <button type="button" className={`${styles.button} ${styles.primaryButton}`} onClick={() => setIsSettingsOpen(false)}>
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {isStatsOpen && (
                <div className={styles.winOverlay} onClick={() => setIsStatsOpen(false)}>
                    <div className={styles.statsCard} onClick={(event) => event.stopPropagation()}>
                        <div className={styles.winTitle}>Statistics</div>
                        <StatisticsRows
                            deviceLabel={deviceLabel}
                            stats={stats}
                            winRate={winRate}
                        />
                        <div className={styles.modalActions}>
                            {!confirmResetStats ? (
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.quitButton}`}
                                    onClick={() => setConfirmResetStats(true)}
                                >
                                    Reset Stats
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className={`${styles.button} ${styles.dangerButton}`}
                                    onClick={() => {
                                        resetStats();
                                        setConfirmResetStats(false);
                                    }}
                                >
                                    Confirm Reset
                                </button>
                            )}
                            <button type="button" className={`${styles.button} ${styles.secondaryButton}`} onClick={() => setIsStatsOpen(false)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </DndContext>
    );
};
