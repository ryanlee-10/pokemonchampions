import React from 'react';
import { motion, AnimatePresence, useReducedMotion, type Variants } from 'motion/react';
import { AlertTriangle, Flag, X, Volume2, Calculator, Settings, Layers } from 'lucide-react';
import { useAppStore } from '../app/store';
import {
  BROADCAST_SPRING,
  GLIDE_EASE,
  INSTANT_TRANSITION,
  MODAL_BACKDROP,
  MODAL_PANEL,
} from '../motion/presets';

const OPTIONS_DRAWER_LEFT: Variants = {
  hidden: { x: '-100%', opacity: 0.6 },
  show: {
    x: 0,
    opacity: 1,
    transition: BROADCAST_SPRING,
  },
  exit: {
    x: '-100%',
    opacity: 0.6,
    transition: { duration: 0.18, ease: GLIDE_EASE },
  },
};

const ARENA_OPTIONS = [
  { id: 'Random', name: 'Random', icon: '🎲' },
  { id: 'Sunlit Meadow', name: 'Meadow', icon: '🌾' },
  { id: 'Terracotta Court', name: 'Courtyard', icon: '🏛️' },
  { id: 'Shrine Courtyard', name: 'Shrine', icon: '🎋' },
  { id: 'League Stadium', name: 'Stadium', icon: '🏟️' },
  { id: 'Coastal Terrace', name: 'Coast', icon: '🌊' },
] as const;

interface BattleOptionsModalProps {
  isOptionsOpen: boolean;
  onCloseOptions: () => void;
  isConcedeOpen: boolean;
  onOpenConcede: () => void;
  onCloseConcede: () => void;
  onConfirmConcede: () => void;
  onShowCalc: () => void;
  onExit: () => void;
}

export const BattleOptionsModal: React.FC<BattleOptionsModalProps> = ({
  isOptionsOpen,
  onCloseOptions,
  isConcedeOpen,
  onOpenConcede,
  onCloseConcede,
  onConfirmConcede,
  onShowCalc,
  onExit,
}) => {
  const settings = useAppStore((s) => s.settings);
  const setSetting = useAppStore((s) => s.setSetting);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = settings.reducedMotion || Boolean(systemReducedMotion);

  return (
    <>
      {/* ---------- Options Slide-Out Drawer (Smooth Slide from Left) ---------- */}
      <AnimatePresence>
        {isOptionsOpen && (
          <>
            <motion.div
              className="bv-opt-backdrop"
              variants={reducedMotion ? undefined : MODAL_BACKDROP}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={onCloseOptions}
            />

            <motion.div
              className="bv-opt-drawer"
              variants={reducedMotion ? undefined : OPTIONS_DRAWER_LEFT}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            >
              <div className="bv-opt-head">
                <div className="bv-opt-title">
                  <Settings size={20} className="bv-opt-title-icon" />
                  <h3>Battle Options</h3>
                </div>
                <button
                  type="button"
                  className="bv-opt-close"
                  onClick={onCloseOptions}
                  aria-label="Close battle options"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Volume Controls */}
              <div className="bv-opt-body">
                <div className="bv-opt-group">
                  <div className="bv-opt-label-row">
                    <span className="bv-opt-label"><Volume2 size={14} /> Master Volume</span>
                    <span className="bv-opt-val">{settings.masterVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={settings.masterVolume}
                    onChange={(e) => setSetting('masterVolume', parseInt(e.target.value) || 0)}
                    className="ev-range-slider"
                    style={{ ['--fill-pct' as string]: `${settings.masterVolume}%` }}
                  />
                </div>

                <div className="bv-opt-group">
                  <div className="bv-opt-label-row">
                    <span className="bv-opt-label">Music Volume</span>
                    <span className="bv-opt-val">{settings.musicVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={settings.musicVolume}
                    onChange={(e) => setSetting('musicVolume', parseInt(e.target.value) || 0)}
                    className="ev-range-slider"
                    style={{ ['--fill-pct' as string]: `${settings.musicVolume}%` }}
                  />
                </div>

                {/* Arena Theme Selector */}
                <div className="bv-opt-group">
                  <div className="bv-opt-label-row">
                    <span className="bv-opt-label">
                      <Layers size={14} className="bv-opt-accent-icon" /> Arena Theme
                    </span>
                    <span className="bv-opt-accent-val">{settings.arenaTheme || 'Random'}</span>
                  </div>
                  <div className="bv-opt-arena-grid">
                    {ARENA_OPTIONS.map((opt) => {
                      const isSelected = (settings.arenaTheme || 'Random') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSetting('arenaTheme', opt.id as typeof settings.arenaTheme)}
                          className={`bv-opt-arena-btn ${isSelected ? 'active' : ''}`}
                        >
                          <span>{opt.icon}</span>
                          <span className="bv-opt-arena-name">{opt.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Calculator */}
                <button
                  type="button"
                  className="bv-opt-calc-btn"
                  onClick={() => { onCloseOptions(); onShowCalc(); }}
                >
                  <Calculator size={18} className="bv-opt-calc-icon" />
                  <span>Damage Calculator</span>
                </button>

                {/* Forfeit & Exit Buttons inside Drawer */}
                <div className="bv-opt-footer">
                  <button
                    type="button"
                    className="bv-opt-forfeit-btn"
                    onClick={() => { onCloseOptions(); onOpenConcede(); }}
                  >
                    <Flag size={18} />
                    <span>Forfeit Match</span>
                  </button>

                  <button
                    type="button"
                    className="bv-opt-exit-btn"
                    onClick={() => { onCloseOptions(); onExit(); }}
                  >
                    <span>Exit to Main Menu</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ---------- Concede Confirmation Modal ---------- */}
      <AnimatePresence>
        {isConcedeOpen && (
          <motion.div
            className="bv-concede-backdrop"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
          >
            <motion.div
              className="bv-concede-modal"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            >
              <div className="bv-concede-icon">
                <AlertTriangle size={32} />
              </div>

              <h3 className="bv-concede-title">Forfeit Match?</h3>

              <p className="bv-concede-desc">
                Are you sure you want to concede? This match will end immediately and count as a defeat.
              </p>

              <div className="bv-concede-actions">
                <button
                  type="button"
                  className="bv-concede-cancel"
                  onClick={onCloseConcede}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="bv-concede-confirm"
                  onClick={() => {
                    onCloseConcede();
                    onConfirmConcede();
                  }}
                >
                  Confirm Forfeit
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
