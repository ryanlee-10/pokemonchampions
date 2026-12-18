import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bot, Brain, Cpu, Crown, Sparkles, Swords, Users, Shield, Zap, Play, Wrench, FileText, X } from 'lucide-react';
import type { BattleFormat, CustomPokemon, PlayerTeam } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { MOVES_DATABASE } from '../data/moves';
import { TYPE_COLORS } from '../data/typeColors';
import { TypeBadge } from '../intro/TypeRing';
import { useAppStore, type CpuDifficulty } from '../app/store';
import { CPU_ARCHETYPES, CPU_DIFFICULTIES } from '../engine/cpuAi';
import { NEURAL_WEIGHTS } from '../engine/neuralWeights';
import '../styles/arena-menus.css';

const SNAP_SPRING = { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.8 };
const PANEL_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.85 };
const DRAWER_SPRING = { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.85 };
const GLIDE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const INSTANT_TRANSITION = { duration: 0.01 };

interface CpuSetupProps {
  initialFormat?: BattleFormat;
  team?: CustomPokemon[];
  teams?: PlayerTeam[];
  activeTeamIdx?: number;
  onSelectTeamIdx?: (idx: number) => void;
  onBack?: () => void;
  onTeambuilder?: () => void;
  onStart: (format: BattleFormat) => void;
}

const formatItemDisplayName = (itemId?: string) => {
  if (!itemId || itemId === 'none') return 'No item';
  const itemObj = HELD_ITEMS.find((i) => i.id === itemId);
  return itemObj?.name || itemId.replace(/_/g, ' ');
};

export const CpuSetup: React.FC<CpuSetupProps> = ({
  initialFormat = 'Doubles',
  team = [],
  teams = [],
  activeTeamIdx = 0,
  onSelectTeamIdx,
  onTeambuilder,
  onStart,
}) => {
  const [selectedFormat, setSelectedFormat] = useState<BattleFormat>(initialFormat);
  const [showOtsModal, setShowOtsModal] = useState<boolean>(false);

  const cpuArchetype = useAppStore((s) => s.cpuArchetype);
  const cpuDifficulty = useAppStore((s) => s.cpuDifficulty);
  const setCpuArchetype = useAppStore((s) => s.setCpuArchetype);
  const setCpuDifficulty = useAppStore((s) => s.setCpuDifficulty);
  const storeReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const osReducedMotion = useReducedMotion();
  const reducedMotion = storeReducedMotion || Boolean(osReducedMotion);

  useEffect(() => {
    if (!showOtsModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowOtsModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showOtsModal]);

  const activeArchetype =
    CPU_ARCHETYPES.find((a) => a.id === cpuArchetype) || CPU_ARCHETYPES[0];
  const activeDifficultyMeta =
    CPU_DIFFICULTIES.find((d) => d.id === cpuDifficulty) || CPU_DIFFICULTIES[1];

  const isNeuralTier = cpuDifficulty === 'master' || cpuDifficulty === 'champion';
  const neuralModelBadge =
    NEURAL_WEIGHTS.source === 'bootstrap'
      ? `Bootstrap NN · GPU-trainable in Colab/Kaggle`
      : NEURAL_WEIGHTS.source === 'self_play'
        ? `RL Self-Play NN · ${NEURAL_WEIGHTS.trainedEpisodes.toLocaleString()} eps`
        : `GPU Trained · ${NEURAL_WEIGHTS.trainedEpisodes.toLocaleString()} eps`;

  const renderDifficultyIcon = (id: CpuDifficulty) => {
    switch (id) {
      case 'casual':
        return <Sparkles size={12} />;
      case 'smart':
        return <Brain size={12} />;
      case 'master':
        return <Cpu size={12} />;
      case 'champion':
        return <Crown size={12} />;
    }
  };

  const getSpeciesInfo = (speciesId: string) => {
    const spec = POKEMON_ROSTER.find((s) => s.id === speciesId);
    return {
      name: spec?.name || speciesId,
      sprite: spec?.spriteUrl || `https://play.pokemonshowdown.com/sprites/gen5/${speciesId}.png`,
    };
  };

  // Check Item Clause
  const itemCounts: Record<string, number> = {};
  team.forEach((p) => {
    if (p.item && p.item !== 'none') {
      itemCounts[p.item] = (itemCounts[p.item] || 0) + 1;
    }
  });
  const duplicateItemIds = Object.keys(itemCounts).filter((id) => itemCounts[id] > 1);
  const duplicateItemLabels = duplicateItemIds.map((id) => formatItemDisplayName(id));
  const isItemClauseValid = duplicateItemIds.length === 0;

  const layoutTransition = reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING;

  return (
    <div className="arena-menu-scene">
      <div className="arena-bg-watermark" aria-hidden />

      {/* Top Header */}
      <motion.header
        className="arena-header-bar"
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, ease: GLIDE_EASE }}
      >
        <div className="arena-header-left">
          <div className="arena-title-wrap">
            <h1>CPU Battle Arena</h1>
            <p>Regulation Set M-C · Simulate Singles or Official VGC Doubles matches</p>
          </div>
        </div>

        <div className="arena-header-badge">
          <Bot size={15} /> Regulation M-C Simulator
        </div>
      </motion.header>

      {/* Main 2-Column Panoramic Layout */}
      <div className="arena-grid-layout">
        {/* Left Column: Match Format & Combat Rules */}
        <motion.div
          className="arena-card-panel"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? INSTANT_TRANSITION : PANEL_SPRING}
        >
          <div className="arena-panel-title">
            <h2><Swords size={18} /> Choose Battle Format</h2>
            <span className="arena-panel-kicker">STEP 1 OF 2</span>
          </div>

          <div className="format-select-grid" role="group" aria-label="Battle Format">
            {/* Singles 1v1 Card */}
            <button
              type="button"
              className={`format-box-card ${selectedFormat === 'Singles' ? 'active-orange' : ''}`}
              onClick={() => setSelectedFormat('Singles')}
              aria-pressed={selectedFormat === 'Singles'}
            >
              {selectedFormat === 'Singles' && (
                <motion.span
                  layoutId="cpu-format-highlight"
                  className="format-card-active-bg orange"
                  transition={layoutTransition}
                  aria-hidden
                />
              )}
              <div className="format-box-top">
                <div className="format-badge-big">1 v 1</div>
                <div className="format-badge-sub">Singles</div>
              </div>
              <img
                src="https://play.pokemonshowdown.com/sprites/ani/garchomp.gif"
                alt="Singles mascot"
                className="format-box-mascot"
                draggable={false}
              />
              <div className="format-box-info">
                <h3>Singles Battle</h3>
                <p>1 active Pokémon on field. Bring 6, pick 3 to battle.</p>
              </div>
            </button>

            {/* Doubles 2v2 Card */}
            <button
              type="button"
              className={`format-box-card ${selectedFormat === 'Doubles' ? 'active' : ''}`}
              onClick={() => setSelectedFormat('Doubles')}
              aria-pressed={selectedFormat === 'Doubles'}
            >
              {selectedFormat === 'Doubles' && (
                <motion.span
                  layoutId="cpu-format-highlight"
                  className="format-card-active-bg cyan"
                  transition={layoutTransition}
                  aria-hidden
                />
              )}
              <div className="format-box-top">
                <div className="format-badge-big">2 v 2</div>
                <div className="format-badge-sub">Doubles VGC</div>
              </div>
              <img
                src="https://play.pokemonshowdown.com/sprites/ani/incineroar.gif"
                alt="Doubles mascot"
                className="format-box-mascot"
                draggable={false}
              />
              <div className="format-box-info">
                <h3>Official Doubles</h3>
                <p>2 active Pokémon. Official VGC rules. Bring 6, pick 4.</p>
              </div>
            </button>
          </div>

          {/* CPU Opponent Archetype & AI Difficulty Selector */}
          <div className="cpu-ai-section">
            <div className="cpu-ai-header">
              <div className="cpu-ai-label">
                <Brain size={14} /> CPU Opponent &amp; AI Mode
              </div>
              <div className="cpu-diff-toggle" role="group" aria-label="CPU AI Difficulty">
                {CPU_DIFFICULTIES.map((tier) => {
                  const isActive = cpuDifficulty === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      className={`cpu-diff-btn ${tier.id} ${isActive ? 'active' : ''}`}
                      onClick={() => setCpuDifficulty(tier.id)}
                      aria-pressed={isActive}
                      title={tier.description}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="cpu-diff-pill"
                          className={`cpu-diff-active-pill ${tier.id}`}
                          transition={layoutTransition}
                          aria-hidden
                        />
                      )}
                      <span className="cpu-diff-btn-label">
                        {renderDifficultyIcon(tier.id)} {tier.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cpu-ai-desc">
              <span>{activeDifficultyMeta.description}</span>
              {isNeuralTier && (
                <span className="cpu-ai-model-badge">{neuralModelBadge}</span>
              )}
            </div>

            <div className="cpu-archetype-grid">
              {CPU_ARCHETYPES.map((arch) => {
                const isSelected = arch.id === cpuArchetype;
                return (
                  <button
                    key={arch.id}
                    type="button"
                    className={`cpu-arch-card ${isSelected ? 'active' : ''}`}
                    onClick={() => setCpuArchetype(arch.id)}
                    aria-pressed={isSelected}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="cpu-archetype-highlight"
                        className="cpu-arch-active-bg"
                        transition={layoutTransition}
                        aria-hidden
                      />
                    )}
                    <div className="cpu-arch-top">
                      <span className="cpu-arch-badge">{arch.badge}</span>
                      <div className="cpu-arch-mini-lead">
                        {arch.speciesIds.slice(0, 3).map((spId) => {
                          const info = getSpeciesInfo(spId);
                          return (
                            <img
                              key={spId}
                              src={info.sprite}
                              alt={info.name}
                              title={info.name}
                              draggable={false}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <div className="cpu-arch-name">{arch.name}</div>
                    <div className="cpu-arch-tagline">{arch.tagline}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rules Strip */}
          <div style={{ marginTop: 'auto' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px' }}>
              Battle Environment Specifications
            </div>
            <div className="battle-rules-strip">
              <div className="rule-chip highlight"><Zap size={13} /> Level 50 Auto-Scaled</div>
              <div className="rule-chip"><Shield size={13} /> Mega Evolution Active</div>
              <div className="rule-chip">Dynamic Weather &amp; Terrains</div>
              <div className="rule-chip highlight">
                {selectedFormat === 'Singles' ? 'Bring 6, Pick 3' : 'Bring 6, Pick 4'}
              </div>
              <div className="rule-chip">Regulation M-C Ruleset</div>
            </div>
          </div>
        </motion.div>

        {/* Right Column: Deployed Team & Match Launch */}
        <motion.div
          className="arena-card-panel"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            reducedMotion
              ? INSTANT_TRANSITION
              : { ...PANEL_SPRING, delay: 0.055 }
          }
        >
          <div className="arena-panel-title">
            <h2><Users size={18} /> Deployed Battle Party</h2>
            <div className="team-header-controls">
              {teams.length > 0 && onSelectTeamIdx && (
                <select
                  className="team-dropdown"
                  value={activeTeamIdx}
                  onChange={(e) => onSelectTeamIdx(Number(e.target.value))}
                >
                  {teams.map((t, idx) => (
                    <option key={idx} value={idx}>
                      {t.name} ({t.pokemon.length}/6)
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="team-edit-shortcut"
                onClick={() => setShowOtsModal(true)}
                title="View Open Team Sheet (Regulation M-C)"
              >
                <FileText size={12} /> Team Sheet
              </button>
              {onTeambuilder && (
                <button
                  type="button"
                  className="team-edit-shortcut"
                  onClick={onTeambuilder}
                  title="Open Teambuilder to modify boxes and party"
                >
                  <Wrench size={12} /> Edit Team
                </button>
              )}
            </div>
          </div>

          {/* 6-Slot Party Grid (2x3) */}
          <div className="team-mon-grid">
            {team.length > 0 ? (
              team.slice(0, 6).map((mon) => {
                const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
                const types = spec?.types || ['Normal'];
                const sprite = spec?.spriteUrl || `https://play.pokemonshowdown.com/sprites/gen5/${mon.speciesId}.png`;
                const itemClean = formatItemDisplayName(mon.item);

                return (
                  <div key={mon.id} className="mon-slot-card">
                    <img src={sprite} alt={mon.nickname} className="mon-slot-sprite" draggable={false} />
                    <div className="mon-slot-details">
                      <div className="mon-slot-name">{mon.nickname}</div>
                      <div className="mon-slot-sub">
                        <span className="mon-slot-item">{itemClean}</span>
                      </div>
                    </div>
                    <div className="mon-slot-types">
                      {types.map((t) => (
                        <TypeBadge key={t} type={t} size={18} />
                      ))}
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ gridColumn: '1 / -1', padding: '24px', textAlign: 'center', color: 'var(--z-muted)' }}>
                No Pokémon found in active team.
              </div>
            )}
          </div>

          {/* Item clause status */}
          <div style={{ marginBottom: '16px' }}>
            {isItemClauseValid ? (
              <div className="item-clause-badge">
                <span>✓</span> Item Clause Validated (All Pokémon hold unique items)
              </div>
            ) : (
              <div className="item-clause-badge invalid">
                <span>⚠️</span> Duplicate item detected ({duplicateItemLabels.join(', ')}). Unique items required for ranked play.
              </div>
            )}
          </div>

          {/* CPU Opponent Preview Box */}
          <div className="opponent-preview-box archetype-preview">
            <div className="opponent-preview-header">
              <div className="opponent-preview-left">
                <div className="opponent-avatar">🤖</div>
                <div>
                  <h4>{activeArchetype.name}</h4>
                  <p>{activeArchetype.tagline}</p>
                </div>
              </div>
              <div className="opponent-meta-pills">
                <span className="opponent-pill">{activeArchetype.badge}</span>
                <span className={`opponent-pill ${cpuDifficulty}`}>
                  {activeDifficultyMeta.pillLabel}
                </span>
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeArchetype.id}
                className="opponent-sprite-strip"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.18, ease: GLIDE_EASE }}
              >
                {activeArchetype.speciesIds.map((spId) => {
                  const info = getSpeciesInfo(spId);
                  return (
                    <div key={spId} className="opponent-mini-mon" title={info.name}>
                      <img src={info.sprite} alt={info.name} draggable={false} />
                      <span>{info.name}</span>
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Giant Launch Button */}
          <button
            type="button"
            className="arena-launch-btn"
            onClick={() => onStart(selectedFormat)}
          >
            <Play size={20} fill="currentColor" />
            ENTER BATTLE ARENA ({selectedFormat.toUpperCase()})
          </button>
        </motion.div>
      </div>

      {/* Regulation M-C Open Team Sheet Slide-Over Glass Drawer */}
      <AnimatePresence>
        {showOtsModal && (
          <motion.div
            className="ots-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.2, ease: GLIDE_EASE }}
            onClick={() => setShowOtsModal(false)}
          >
            <motion.aside
              className="ots-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ots-drawer-title"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 40 }}
              transition={reducedMotion ? INSTANT_TRANSITION : DRAWER_SPRING}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ots-drawer-header">
                <div>
                  <div className="ots-drawer-kicker">
                    <FileText size={12} /> REGULATION SET M-C · OPEN TEAM SHEET
                  </div>
                  <h3 id="ots-drawer-title" className="ots-drawer-title">
                    {teams[activeTeamIdx]?.name || 'Active Battle Party'}
                  </h3>
                  <p className="ots-drawer-sub">
                    {selectedFormat} · Level 50 Auto-Scaled · {team.length}/6 Registered
                  </p>
                </div>
                <div className="ots-drawer-actions">
                  <span className="ots-esc-kbd" aria-hidden>ESC</span>
                  <button
                    type="button"
                    className="ots-drawer-close"
                    onClick={() => setShowOtsModal(false)}
                    aria-label="Close Open Team Sheet"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="ots-drawer-body">
                {team.slice(0, 6).map((mon, idx) => {
                  const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
                  const types = spec?.types || ['Normal'];
                  const sprite = spec?.spriteUrl || `https://play.pokemonshowdown.com/sprites/gen5/${mon.speciesId}.png`;
                  const itemName = formatItemDisplayName(mon.item);

                  return (
                    <motion.div
                      key={mon.id}
                      className="ots-mon-card"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.2, delay: 0.03 * idx, ease: GLIDE_EASE }
                      }
                    >
                      <div className="ots-mon-head">
                        <div className="ots-mon-sprite-wrap">
                          <img src={sprite} alt={mon.nickname || spec?.name} draggable={false} />
                        </div>
                        <div className="ots-mon-meta">
                          <div className="ots-mon-name-row">
                            <div className="ots-mon-name">{mon.nickname || spec?.name}</div>
                            <div className="ots-mon-types">
                              {types.map((t) => (
                                <TypeBadge key={t} type={t} size={16} />
                              ))}
                            </div>
                          </div>
                          <div className="ots-mon-item">{itemName}</div>
                          <div className="ots-mon-ability">
                            {mon.ability} · {mon.nature}
                          </div>
                        </div>
                      </div>

                      <div className="ots-mon-moves">
                        {(mon.moves || []).slice(0, 4).map((mId) => {
                          const mv = MOVES_DATABASE[mId];
                          const moveColor = mv ? TYPE_COLORS[mv.type] || '#64748b' : '#64748b';
                          return (
                            <span
                              key={mId}
                              className="ots-move-chip"
                              style={{ ['--mc' as string]: moveColor }}
                            >
                              {mv?.name || mId}
                            </span>
                          );
                        })}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
