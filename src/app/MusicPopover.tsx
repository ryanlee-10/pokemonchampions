import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { audioManager, useAudio } from '../audio/audioManager';
import { playSfx } from '../audio/sfx';
import {
  INSTANT_TRANSITION,
  MODAL_BACKDROP,
  MODAL_PANEL,
  STAGE_CONTAINER,
  STAGE_ITEM,
} from '../motion/presets';
import { useAppStore } from './store';

export const MusicPopover: React.FC = () => {
  const open = useAppStore((s) => s.musicOpen);
  const setOpen = useAppStore((s) => s.setMusicOpen);
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const osReduced = useReducedMotion();
  const reduced = Boolean(osReduced || storeReduced);
  const audio = useAudio();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="music-scrim"
            className="popover-scrim"
            variants={reduced ? undefined : MODAL_BACKDROP}
            initial={reduced ? { opacity: 0 } : 'hidden'}
            animate={reduced ? { opacity: 1 } : 'show'}
            exit={reduced ? { opacity: 0 } : 'exit'}
            transition={reduced ? INSTANT_TRANSITION : undefined}
            onClick={() => setOpen(false)}
          />
          <motion.div
            key="music-panel"
            className="music-popover"
            role="dialog"
            aria-label="Music Player"
            variants={reduced ? undefined : MODAL_PANEL}
            initial={reduced ? { opacity: 0 } : 'hidden'}
            animate={reduced ? { opacity: 1 } : 'show'}
            exit={reduced ? { opacity: 0 } : 'exit'}
            transition={reduced ? INSTANT_TRANSITION : undefined}
          >
            <header className="mp-head">
              <div className={`eq ${audio.playing ? 'on' : ''}`} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="mp-now">
                <small>Now Playing</small>
                <strong>{audio.current?.title ?? 'Nothing playing'}</strong>
              </div>
              <button
                type="button"
                className="mp-ctl"
                onClick={() => {
                  playSfx('select');
                  audioManager.toggle();
                }}
                aria-label="Play/Pause"
              >
                {audio.playing ? '❚❚' : '▶'}
              </button>
              <button
                type="button"
                className="mp-ctl"
                onClick={() => {
                  playSfx('select');
                  audioManager.next();
                }}
                aria-label="Next"
              >
                ⏭
              </button>
            </header>
            <motion.ul
              className="mp-list"
              variants={reduced ? undefined : STAGE_CONTAINER}
              initial={reduced ? false : 'hidden'}
              animate="show"
            >
              {audio.tracks.length === 0 && (
                <li className="mp-empty">
                  No tracks found. Add MP3s to <code>public/audio/</code> and list them in <code>playlist.json</code>.
                </li>
              )}
              {audio.tracks.map((t, i) => {
                const active = audio.current?.file === t.file;
                return (
                  <motion.li
                    key={t.file}
                    variants={reduced ? undefined : STAGE_ITEM}
                  >
                    <button
                      type="button"
                      className={`mp-track ${active ? 'active' : ''}`}
                      onClick={() => {
                        playSfx('select');
                        audioManager.playTrack(t);
                      }}
                    >
                      <span className="mp-idx tnum">{active && audio.playing ? '♪' : i + 1}</span>
                      {t.title}
                    </button>
                  </motion.li>
                );
              })}
            </motion.ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
