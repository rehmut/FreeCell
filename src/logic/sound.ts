let audioCtx: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioCtx) {
        try {
            audioCtx = new AudioContextCtor();
        } catch {
            return null;
        }
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => undefined);
    }
    return audioCtx;
};

const playTone = (
    frequency: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.06,
    delay = 0
) => {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
};

export const playCardMoveSound = (enabled: boolean) => {
    if (!enabled) return;
    playTone(320, 0.06, 'triangle', 0.05);
    playTone(420, 0.05, 'sine', 0.03, 0.02);
};

export const playFoundationSound = (enabled: boolean) => {
    if (!enabled) return;
    playTone(523.25, 0.08, 'sine', 0.06);
    playTone(659.25, 0.1, 'sine', 0.05, 0.04);
};

export const playUndoSound = (enabled: boolean) => {
    if (!enabled) return;
    playTone(360, 0.06, 'sine', 0.04);
    playTone(260, 0.08, 'sine', 0.04, 0.03);
};

export const playHintSound = (enabled: boolean) => {
    if (!enabled) return;
    playTone(587.33, 0.09, 'sine', 0.05);
    playTone(783.99, 0.12, 'sine', 0.05, 0.06);
};

export const playWinSound = (enabled: boolean) => {
    if (!enabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
        playTone(freq, 0.22, 'triangle', 0.07, idx * 0.09);
    });
};
