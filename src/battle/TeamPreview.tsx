import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Shield, Sparkles, Check, X, Layers } from 'lucide-react';
import type { BattleFormat, CustomPokemon } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { MOVES_DATABASE } from '../data/moves';
import { TypeBadge } from '../intro/TypeRing';
import { TYPE_COLORS } from '../data/typeColors';
import { useAppStore } from '../app/store';
import { getSpriteUrls } from './types';
import '../styles/battleview.css';
import './TeamPreview.css';

const SNAP_SPRING = { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.8 };
const POP_SPRING = { type: 'spring' as const, stiffness: 500, damping: 30, mass: 0.75 };
const GLIDE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const INSTANT_TRANSITION = { duration: 0.01 };

interface TeamPreviewProps {
  format: BattleFormat;
  playerTeam: CustomPokemon[];
  requiredPicks: number;
  selectedPickIds: string[];
  isWaitingForOpponentTeam: boolean;
  onTogglePick: (id: string) => void;
  onConfirm: (forcedPicks?: string[]) => void;
  onExit: () => void;
}

const getSlotLabel = (format: BattleFormat, pickIndex: number): { label: string; isLead: boolean } => {
  const leadCount = format === 'Singles' ? 1 : 2;
  const isLead = pickIndex < leadCount;
  const label = isLead
    ? `LEAD #${pickIndex + 1}`
    : `BENCH #${pickIndex - leadCount + 1}`;
  return { label, isLead };
};

const getCleanItemName = (itemId?: string) => {
  if (!itemId || itemId === 'none') return 'None';
  const itemObj = HELD_ITEMS.find((i) => i.id === itemId);
  return itemObj?.name || itemId.replace(/_/g, ' ');
};

export const TeamPreview: React.FC<TeamPreviewProps> = ({
  format,
  playerTeam,
  requiredPicks,
  selectedPickIds,
  isWaitingForOpponentTeam,
  onTogglePick,
  onConfirm,
  onExit,
}) => {
  const [timeLeft, setTimeLeft] = React.useState(90);
  const storeReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const osReducedMotion = useReducedMotion();
  const reducedMotion = storeReducedMotion || Boolean(osReducedMotion);

  React.useEffect(() => {
    if (isWaitingForOpponentTeam) return;
    if (timeLeft <= 0) {
      const finalPicks = [...selectedPickIds];
      if (finalPicks.length < requiredPicks) {
        playerTeam.forEach((pkmn) => {
          if (!finalPicks.includes(pkmn.id) && finalPicks.length < requiredPicks) {
            finalPicks.push(pkmn.id);
          }
        });
      }
      onConfirm(finalPicks);
      return;
    }
    const timer = setTimeout(() => setTimeLeft((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [timeLeft, isWaitingForOpponentTeam, selectedPickIds, requiredPicks, playerTeam, onConfirm]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const canConfirm = selectedPickIds.length >= requiredPicks && !isWaitingForOpponentTeam;
  const isRosterFull = selectedPickIds.length >= requiredPicks;

  const dockSlots = Array.from({ length: requiredPicks }, (_, idx) => {
    const meta = getSlotLabel(format, idx);
    const pickedId = selectedPickIds[idx];
    const pkmn = pickedId ? playerTeam.find((p) => p.id === pickedId) : undefined;
    return { idx, ...meta, pkmn };
  });

  return (
    <div className="tp-root">
      <div className="tp-bg-glow" aria-hidden />
      <div className="tp-bg-grid" aria-hidden />

      <div className="tp-shell">
        <motion.header
          className="tp-header"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, ease: GLIDE_EASE }}
        >
          <button type="button" className="bv-chip" onClick={onExit}>
            <ArrowLeft size={15} /> Exit to Lobby
          </button>

          <div className="tp-title-block">
            <div className="tp-kicker">
              <Shield size={14} /> REGULATION M-C · {format.toUpperCase()}
            </div>
            <h1>Team Preview — Pick {requiredPicks} of {playerTeam.length}</h1>
            <p>{format === 'Singles' ? 'Pick 1 Lead and 2 Bench Pokémon' : 'Pick 2 Leads and 2 Bench Pokémon'}</p>
          </div>

          <div className="tp-header-right">
            {!isWaitingForOpponentTeam && (
              <div className={`bv-timer ${timeLeft <= 15 ? 'urgent-pulse' : ''}`}>
                <span>PICK TIME</span>
                <b>{formatTime(timeLeft)}</b>
              </div>
            )}
            <button
              type="button"
              className={`tp-confirm-btn ${canConfirm ? 'ready' : ''}`}
              disabled={!canConfirm}
              onClick={() => onConfirm()}
            >
              <Sparkles size={16} />
              <span className="tp-confirm-count">
                Enter Arena ({selectedPickIds.length}/{requiredPicks})
              </span>
            </button>
          </div>
        </motion.header>

        <AnimatePresence>
          {isWaitingForOpponentTeam && (
            <motion.div
              className="tp-waiting-banner"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.2, ease: GLIDE_EASE }}
            >
              <span className="tp-spinner" />
              <span>Team locked in! Waiting for opponent to choose their Pokémon…</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Selected Order Dock */}
        <motion.section
          className="tp-order-dock"
          aria-label="Selected Battle Order"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, delay: 0.04, ease: GLIDE_EASE }}
        >
          <div className="tp-dock-header">
            <div className="tp-dock-title">
              <Layers size={14} /> Selected Battle Order
              <span className="tp-dock-hint">
                · {selectedPickIds.length > 0 ? 'Click any slot to remove' : 'Choose your opening lead'}
              </span>
            </div>
            <span className={`tp-dock-count ${isRosterFull ? 'complete' : ''}`}>
              {selectedPickIds.length} / {requiredPicks} Ready
            </span>
          </div>

          <div
            className="tp-dock-slots"
            style={{ ['--slot-count' as string]: requiredPicks }}
          >
            {dockSlots.map(({ idx, label, isLead, pkmn }) => {
              const spec = pkmn ? POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId) : undefined;
              const primaryType = spec?.types[0] || 'Normal';
              const typeColor = TYPE_COLORS[primaryType] || '#38bdf8';
              const isNextSlot = !pkmn && idx === selectedPickIds.length && !isWaitingForOpponentTeam;

              return (
                <div
                  key={label}
                  className={`tp-dock-slot-shell ${isLead ? 'is-lead' : 'is-bench'} ${pkmn ? 'filled' : ''} ${isNextSlot ? 'is-next' : ''}`}
                  style={pkmn ? { ['--tc' as string]: typeColor } : undefined}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {pkmn ? (
                      <motion.button
                        key={pkmn.id}
                        type="button"
                        className="tp-dock-filled-btn"
                        disabled={isWaitingForOpponentTeam}
                        onClick={() => onTogglePick(pkmn.id)}
                        title={`Remove ${pkmn.nickname || spec?.name} from ${label}`}
                        aria-label={`Remove ${pkmn.nickname || spec?.name} from ${label}`}
                        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82, y: -6 }}
                        transition={reducedMotion ? INSTANT_TRANSITION : POP_SPRING}
                      >
                        <div className="tp-dock-sprite-wrap">
                          <img
                            src={getSpriteUrls(pkmn.speciesId).front}
                            alt={spec?.name || pkmn.nickname}
                            draggable={false}
                            onError={(e) => {
                              if (spec?.spriteUrl) {
                                (e.currentTarget as HTMLImageElement).src = spec.spriteUrl;
                              }
                            }}
                          />
                        </div>
                        <div className="tp-dock-info">
                          <span className={`tp-dock-tag ${isLead ? 'lead' : 'bench'}`}>
                            {label}
                          </span>
                          <span className="tp-dock-mon-name">{pkmn.nickname || spec?.name}</span>
                        </div>
                        {!isWaitingForOpponentTeam && (
                          <span className="tp-dock-remove" aria-hidden>
                            <X size={13} />
                          </span>
                        )}
                      </motion.button>
                    ) : (
                      <motion.div
                        key={`empty-${label}`}
                        className="tp-dock-empty"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.14 }}
                      >
                        <span className={`tp-dock-tag ${isLead ? 'lead' : 'bench'}`}>
                          {label}
                        </span>
                        <span className="tp-dock-placeholder">
                          {isNextSlot ? 'Select next Pokémon…' : 'Empty slot'}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* 6-Pokémon Pick Grid */}
        <div className="tp-grid">
          {playerTeam.map((pkmn, cardIndex) => {
            const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
            const pickIndex = selectedPickIds.indexOf(pkmn.id);
            const isPicked = pickIndex !== -1;
            const slotMeta = isPicked ? getSlotLabel(format, pickIndex) : null;
            const isLead = slotMeta?.isLead ?? false;
            const primaryType = spec?.types[0] || 'Normal';
            const typeColor = TYPE_COLORS[primaryType] || '#6366f1';
            const cleanItem = getCleanItemName(pkmn.item);

            return (
              <motion.button
                type="button"
                key={pkmn.id}
                disabled={isWaitingForOpponentTeam}
                aria-pressed={isPicked}
                className={`tp-card ${isPicked ? 'picked' : ''} ${isLead ? 'lead' : ''} ${!isPicked && isRosterFull ? 'roster-full' : ''}`}
                style={{ ['--tc' as string]: typeColor }}
                onClick={() => onTogglePick(pkmn.id)}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
                animate={{
                  opacity: !isPicked && isRosterFull ? 0.62 : 1,
                  y: 0,
                  scale: isPicked && !reducedMotion ? 1.012 : 1,
                }}
                whileHover={
                  reducedMotion || isWaitingForOpponentTeam
                    ? undefined
                    : { opacity: 1, y: -4, scale: isPicked ? 1.02 : 1.01 }
                }
                whileTap={
                  reducedMotion || isWaitingForOpponentTeam
                    ? undefined
                    : { scale: 0.985 }
                }
                transition={
                  reducedMotion
                    ? INSTANT_TRANSITION
                    : {
                        ...SNAP_SPRING,
                        opacity: { duration: 0.2, delay: 0.02 * cardIndex, ease: GLIDE_EASE },
                      }
                }
              >
                <div className="tp-card-glow" aria-hidden />
                <div className="tp-card-accent" aria-hidden />

                <AnimatePresence>
                  {isPicked && slotMeta && (
                    <motion.div
                      key={slotMeta.label}
                      className={`tp-slot-badge ${isLead ? 'lead' : 'bench'}`}
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: -4 }}
                      transition={reducedMotion ? INSTANT_TRANSITION : POP_SPRING}
                    >
                      <Check size={12} strokeWidth={3} />
                      <span>{slotMeta.label}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="tp-card-top">
                  <div className="tp-sprite-box">
                    <img
                      src={getSpriteUrls(pkmn.speciesId).front}
                      alt={spec?.name || pkmn.nickname}
                      draggable={false}
                      onError={(e) => {
                        if (spec?.spriteUrl) {
                          (e.currentTarget as HTMLImageElement).src = spec.spriteUrl;
                        }
                      }}
                    />
                  </div>
                  <div className="tp-identity">
                    <div className="tp-name-row">
                      <h3>{pkmn.nickname || spec?.name}</h3>
                      <span className="tp-lv">Lv.{pkmn.level || 50}</span>
                    </div>
                    <div className="tp-types">
                      {(spec?.types || []).map((t) => (
                        <TypeBadge key={t} type={t} size={20} />
                      ))}
                    </div>
                    <div className="tp-meta">
                      <span><b>Item:</b> {cleanItem}</span>
                      <span><b>Ability:</b> {pkmn.ability}</span>
                    </div>
                  </div>
                </div>

                <div className="tp-moves">
                  {pkmn.moves.slice(0, 4).map((mId) => {
                    const mv = MOVES_DATABASE[mId];
                    if (!mv) return null;
                    return (
                      <span
                        key={mId}
                        className="tp-move-pill"
                        style={{ ['--mc' as string]: TYPE_COLORS[mv.type] || '#64748b' }}
                      >
                        {mv.name}
                      </span>
                    );
                  })}
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
