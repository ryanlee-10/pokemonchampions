import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Bot, Brain, Sparkles, Swords, Users, Shield, Zap, Play, Wrench, FileText, X } from 'lucide-react';
import type { BattleFormat, CustomPokemon, PlayerTeam } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { MOVES_DATABASE } from '../data/moves';
import { TypeBadge } from '../intro/TypeRing';
import { useAppStore } from '../app/store';
import { CPU_ARCHETYPES } from '../engine/cpuAi';
import '../styles/arena-menus.css';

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

  const activeArchetype =
    CPU_ARCHETYPES.find((a) => a.id === cpuArchetype) || CPU_ARCHETYPES[0];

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
  const isItemClauseValid = duplicateItemIds.length === 0;

  return (
    <div className="arena-menu-scene animate-in">
      <div className="arena-bg-watermark" aria-hidden />

      {/* Top Header */}
      <header className="arena-header-bar">
        <div className="arena-header-left">
          <div className="arena-title-wrap">
            <h1>CPU Battle Arena</h1>
            <p>Regulation Set M-C · Simulate Singles or Official VGC Doubles matches</p>
          </div>
        </div>

        <div className="arena-header-badge">
          <Bot size={15} /> Regulation M-C Simulator
        </div>
      </header>

      {/* Main 2-Column Panoramic Layout */}
      <div className="arena-grid-layout">
        {/* Left Column: Match Format & Combat Rules */}
        <motion.div
          className="arena-card-panel"
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="arena-panel-title">
            <h2><Swords size={18} /> Choose Battle Format</h2>
            <span style={{ fontSize: '11px', color: 'var(--z-muted)', fontWeight: 600, letterSpacing: '0.05em' }}>
              STEP 1 OF 2
            </span>
          </div>

          <div className="format-select-grid">
            {/* Singles 1v1 Card */}
            <div
              className={`format-box-card ${selectedFormat === 'Singles' ? 'active-orange' : ''}`}
              onClick={() => setSelectedFormat('Singles')}
              role="button"
              tabIndex={0}
            >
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
            </div>

            {/* Doubles 2v2 Card */}
            <div
              className={`format-box-card ${selectedFormat === 'Doubles' ? 'active' : ''}`}
              onClick={() => setSelectedFormat('Doubles')}
              role="button"
              tabIndex={0}
            >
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
            </div>
          </div>

          {/* CPU Opponent Archetype & AI Difficulty Selector */}
          <div className="cpu-ai-section">
            <div className="cpu-ai-header">
              <div className="cpu-ai-label">
                <Brain size={14} /> CPU Opponent &amp; AI Mode
              </div>
              <div className="cpu-diff-toggle" role="group" aria-label="CPU AI Difficulty">
                <button
                  type="button"
                  className={`cpu-diff-btn casual ${cpuDifficulty === 'casual' ? 'active' : ''}`}
                  onClick={() => setCpuDifficulty('casual')}
                  aria-pressed={cpuDifficulty === 'casual'}
                >
                  <Sparkles size={12} /> Casual
                </button>
                <button
                  type="button"
                  className={`cpu-diff-btn ${cpuDifficulty === 'smart' ? 'active' : ''}`}
                  onClick={() => setCpuDifficulty('smart')}
                  aria-pressed={cpuDifficulty === 'smart'}
                >
                  <Brain size={12} /> Smart Meta AI
                </button>
              </div>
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
              <div className="rule-chip">Dynamic Weather & Terrains</div>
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
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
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

          {/* 6-Slot Party Grid */}
          <div className="team-mon-grid">
            {team.length > 0 ? (
              team.slice(0, 6).map((mon) => {
                const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
                const types = spec?.types || ['Normal'];
                const sprite = spec?.spriteUrl || `https://play.pokemonshowdown.com/sprites/gen5/${mon.speciesId}.png`;
                const itemObj = HELD_ITEMS.find((i) => i.id === mon.item);
                const itemClean = mon.item && mon.item !== 'none' ? (itemObj?.name || mon.item.replace(/_/g, ' ')) : 'No item';

                return (
                  <div key={mon.id} className="mon-slot-card">
                    <img src={sprite} alt={mon.nickname} className="mon-slot-sprite" />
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
                <span>⚠️</span> Duplicate item detected ({duplicateItemIds.join(', ')}). Unique items required for ranked play.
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
                <span className={`opponent-pill ${cpuDifficulty === 'smart' ? 'smart' : 'casual'}`}>
                  {cpuDifficulty === 'smart' ? 'Smart Meta AI' : 'Casual AI'}
                </span>
              </div>
            </div>

            <div className="opponent-sprite-strip">
              {activeArchetype.speciesIds.map((spId) => {
                const info = getSpeciesInfo(spId);
                return (
                  <div key={spId} className="opponent-mini-mon" title={info.name}>
                    <img src={info.sprite} alt={info.name} draggable={false} />
                    <span>{info.name}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Giant Launch Button */}
          <button
            className="arena-launch-btn"
            onClick={() => onStart(selectedFormat)}
          >
            <Play size={20} fill="currentColor" />
            ENTER BATTLE ARENA ({selectedFormat.toUpperCase()})
          </button>
        </motion.div>
      </div>

      {/* Regulation M-C Open Team Sheet Modal */}
      {showOtsModal && (
        <div className="modal-overlay" onClick={() => setShowOtsModal(false)}>
          <div className="modal-content animate-in" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '820px' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 900 }}>Open Team Sheet (OTS) · Regulation Set M-C</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--z-muted)' }}>
                  {teams[activeTeamIdx]?.name || 'Active Battle Party'} · Level 50 Auto-Scaled
                </p>
              </div>
              <button className="btn-ghost" onClick={() => setShowOtsModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              {team.slice(0, 6).map((mon) => {
                const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
                const itemObj = HELD_ITEMS.find((i) => i.id === mon.item);
                const itemName = mon.item && mon.item !== 'none' ? (itemObj?.name || mon.item) : 'No Item';
                return (
                  <div key={mon.id} style={{ padding: '12px 14px', borderRadius: '14px', background: 'rgba(15, 23, 42, 0.75)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                      <img src={spec?.spriteUrl} alt={mon.nickname} style={{ width: '44px', height: '44px', objectFit: 'contain' }} />
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '14px' }}>{mon.nickname || spec?.name}</div>
                        <div style={{ fontSize: '11px', color: '#38bdf8', fontWeight: 700 }}>{itemName}</div>
                        <div style={{ fontSize: '11px', color: '#94a3b8' }}>Ability: {mon.ability} · {mon.nature}</div>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                      {(mon.moves || []).slice(0, 4).map((mId) => (
                        <span key={mId} style={{ fontSize: '11px', fontWeight: 700, padding: '3px 7px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          • {MOVES_DATABASE[mId]?.name || mId}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
