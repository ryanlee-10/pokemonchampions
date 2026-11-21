import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { audioManager } from '../audio/audioManager';
import { ZenithLogo } from './ZenithLogo';
import { TypeRing } from './TypeRing';

interface Props {
  onFinish: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Full cinematic audio-synced intro sequence (optional replayable sequence).
 * Black screen -> "Welcome to Pokémon Zenith" -> type icons flash -> logo outline trace
 * -> luminous drop flash -> app. Timings key off `audioManager.introDropAt`.
 */
export const IntroSequence: React.FC<Props> = ({ onFinish }) => {
  const [started, setStarted] = useState(false);
  const [stage, setStage] = useState<'welcome' | 'types' | 'trace' | 'flash'>('welcome');
  const timers = useRef<number[]>([]);
  const finished = useRef(false);

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    clearTimers();
    onFinish();
  }, [clearTimers, onFinish]);

  const start = async () => {
    if (started) return;
    setStarted(true);
    await audioManager.startIntro();
    if (finished.current) return;
    const drop = audioManager.introDropAt;
    const at = (frac: number, fn: () => void) => {
      timers.current.push(window.setTimeout(fn, drop * frac));
    };
    at(0.32, () => setStage('types'));
    at(0.52, () => setStage('trace'));
    at(1, () => setStage('flash'));
    at(1.35, finish);
  };

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, finish]);

  const drop = audioManager.introDropAt / 1000;

  return (
    <div className="intro-root">
      {!started && (
        <motion.button
          type="button"
          className="intro-gate"
          onClick={start}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.97 }}
        >
          Click to Begin
        </motion.button>
      )}

      {started && (
        <>
          <button type="button" className="intro-skip" onClick={finish}>
            Skip ›
          </button>
          <AnimatePresence mode="wait">
            {stage === 'welcome' && (
              <motion.div
                key="w"
                className="intro-text"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
              >
                <small>Welcome to</small>
                <h1>Pokémon Zenith</h1>
              </motion.div>
            )}
            {stage === 'types' && (
              <motion.div
                key="t"
                className="intro-types"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.06 }}
                transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
              >
                <TypeRing />
              </motion.div>
            )}
            {(stage === 'trace' || stage === 'flash') && (
              <motion.div
                key="l"
                className="intro-logo"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: stage === 'flash' ? 1.06 : 1 }}
                transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
              >
                <ZenithLogo size={360} trace traceDuration={Math.max(1.2, drop * 0.45)} />
              </motion.div>
            )}
          </AnimatePresence>

          {stage === 'flash' && (
            <motion.div
              className="intro-flash"
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.92, 0] }}
              transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
            />
          )}
        </>
      )}
    </div>
  );
};
