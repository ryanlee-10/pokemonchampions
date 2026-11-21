import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Play } from 'lucide-react';
import { useAppStore, SETTING_PRESETS } from './store';
import type { IntroMode, Settings } from './store';
import { Slider, Toggle, Segmented } from './controls';
import { playSfx } from '../audio/sfx';
import {
  GLIDE_TRANSITION,
  INSTANT_TRANSITION,
  MODAL_BACKDROP,
  MODAL_PANEL,
  SNAP_SPRING,
} from '../motion/presets';

type Page = 'Audio' | 'Graphics' | 'Gameplay';
const PAGES: Page[] = ['Audio', 'Graphics', 'Gameplay'];

type IntroStyleLabel = 'Cinematic' | 'Fast' | 'Skip';
const INTRO_STYLE_OPTIONS: IntroStyleLabel[] = ['Cinematic', 'Fast', 'Skip'];
const INTRO_MODE_TO_LABEL: Record<IntroMode, IntroStyleLabel> = {
  cinematic: 'Cinematic',
  fast: 'Fast',
  skip: 'Skip',
};
const LABEL_TO_INTRO_MODE: Record<IntroStyleLabel, IntroMode> = {
  Cinematic: 'cinematic',
  Fast: 'fast',
  Skip: 'skip',
};

const Row: React.FC<{ title: string; desc?: string; children: React.ReactNode }> = ({ title, desc, children }) => (
  <div className="set-row">
    <div className="set-label"><strong>{title}</strong>{desc && <small>{desc}</small>}</div>
    <div className="set-control">{children}</div>
  </div>
);

export const SettingsPanel: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const setSetting = useAppStore((s) => s.setSetting);
  const loadPreset = useAppStore((s) => s.loadPreset);
  const triggerReplayIntro = useAppStore((s) => s.triggerReplayIntro);
  const osReduced = useReducedMotion();
  const reduced = Boolean(osReduced || settings.reducedMotion);
  const [page, setPage] = useState<Page>('Audio');
  const [preset, setPreset] = useState('Default');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setSetting(k, v);

  return (
    <AnimatePresence>
      {open && (
        <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
          <motion.div
            className="settings-scrim"
            variants={reduced ? undefined : MODAL_BACKDROP}
            initial={reduced ? { opacity: 0 } : 'hidden'}
            animate={reduced ? { opacity: 1 } : 'show'}
            exit={reduced ? { opacity: 0 } : 'exit'}
            transition={reduced ? INSTANT_TRANSITION : undefined}
            onClick={() => setOpen(false)}
          />
          <motion.section
            className="settings-shell"
            variants={reduced ? undefined : MODAL_PANEL}
            initial={reduced ? { opacity: 0 } : 'hidden'}
            animate={reduced ? { opacity: 1 } : 'show'}
            exit={reduced ? { opacity: 0 } : 'exit'}
            transition={reduced ? INSTANT_TRANSITION : undefined}
          >
            <aside className="settings-side">
              <h2>Settings</h2>
              {PAGES.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`side-link ${p === page ? 'active' : ''}`}
                  onClick={() => {
                    playSfx('select');
                    setPage(p);
                  }}
                >
                  {p === page && (
                    <motion.span
                      layoutId="set-pill"
                      className="side-pill"
                      transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                    />
                  )}
                  <span>{p}</span>
                </button>
              ))}
              <div className="preset-box">
                <small>Preset</small>
                <select value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Settings preset">
                  {Object.keys(SETTING_PRESETS).map((n) => <option key={n}>{n}</option>)}
                </select>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    playSfx('select');
                    loadPreset(preset);
                  }}
                >
                  Load Preset
                </button>
              </div>
            </aside>

            <div className="settings-main">
              <AnimatePresence mode="wait">
                <motion.div
                  key={page}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={reduced ? INSTANT_TRANSITION : GLIDE_TRANSITION}
                >
                  <h3>{page}</h3>
                  {page === 'Audio' && (
                    <>
                      <Row title="Master Volume"><Slider value={settings.masterVolume} onChange={set('masterVolume')} /></Row>
                      <Row title="Music Volume"><Slider value={settings.musicVolume} onChange={set('musicVolume')} /></Row>
                      <Row title="Sound Effects"><Slider value={settings.sfxVolume} onChange={set('sfxVolume')} /></Row>
                      <Row title="Mute When Unfocused" desc="Silence audio when this tab is in the background"><Toggle checked={settings.muteWhenBlurred} onChange={set('muteWhenBlurred')} /></Row>
                    </>
                  )}
                  {page === 'Graphics' && (
                    <>
                      <Row title="Animation Speed"><Segmented options={['Slow', 'Normal', 'Fast'] as const} value={settings.animationSpeed} onChange={set('animationSpeed')} /></Row>
                      <Row title="Particle Quality" desc="Rain, snow, sand and move effects"><Segmented options={['Low', 'Medium', 'High'] as const} value={settings.particleQuality} onChange={set('particleQuality')} /></Row>
                      <Row title="Screen Shake"><Toggle checked={settings.screenShake} onChange={set('screenShake')} /></Row>
                      <Row title="Reduced Motion" desc="Minimise animations and transitions"><Toggle checked={settings.reducedMotion} onChange={set('reducedMotion')} /></Row>
                      <Row title="Intro Style" desc="Opening broadcast sequence when launching the arena">
                        <Segmented
                          options={INTRO_STYLE_OPTIONS}
                          value={INTRO_MODE_TO_LABEL[settings.introMode] ?? 'Cinematic'}
                          onChange={(label) => setSetting('introMode', LABEL_TO_INTRO_MODE[label])}
                        />
                      </Row>
                      <Row title="Opening Broadcast" desc="Re-experience the full 4-act Zenith stadium intro">
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => {
                            playSfx('select');
                            triggerReplayIntro();
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '0.62rem 1.15rem',
                            fontSize: '0.86rem',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Play size={14} fill="currentColor" aria-hidden="true" />
                          <span>Replay Cinematic Intro</span>
                        </button>
                      </Row>
                    </>
                  )}
                  {page === 'Gameplay' && (
                    <>
                      <Row title="Battle Text Speed"><Segmented options={['Slow', 'Normal', 'Fast'] as const} value={settings.textSpeed} onChange={set('textSpeed')} /></Row>
                      <Row title="Auto-Skip Move Animations"><Toggle checked={settings.autoSkipAnimations} onChange={set('autoSkipAnimations')} /></Row>
                      <Row title="Show Damage %" desc="Display HP as a percentage"><Toggle checked={settings.showDamagePercent} onChange={set('showDamagePercent')} /></Row>
                      <Row title="Move Timer vs CPU" desc="40-second move timer in CPU battles"><Toggle checked={settings.cpuTimer} onChange={set('cpuTimer')} /></Row>
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
            <button
              type="button"
              className="settings-close"
              onClick={() => {
                playSfx('select');
                setOpen(false);
              }}
              aria-label="Close settings"
            >
              ✕
            </button>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
};
