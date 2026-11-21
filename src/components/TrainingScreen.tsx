import React, { useState } from 'react';
import type { CustomPokemon, StatBlock, StatName } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { NATURES } from '../data/natures';
import { MOVES_DATABASE } from '../data/moves';
import { calculateAllStats } from '../engine/statCalc';
import { ItemSelect } from './ItemSelect';
import { Dumbbell, Check, Sparkles, Search, ArrowUp, ArrowDown, RotateCcw, Zap } from 'lucide-react';

interface TrainingScreenProps {
  pokemonList: CustomPokemon[];
  activeTeamIds?: string[];
  initialPokemonId?: string;
  onUpdatePokemon: (updatedPkmn: CustomPokemon) => void;
  onBackToMenu: () => void;
}

const STAT_LABELS: Record<StatName, string> = {
  hp: 'HP',
  attack: 'Attack',
  defense: 'Defense',
  spAtk: 'Sp. Atk',
  spDef: 'Sp. Def',
  speed: 'Speed'
};

const STAT_SHORT: Record<StatName, string> = {
  hp: 'HP',
  attack: 'Atk',
  defense: 'Def',
  spAtk: 'SpA',
  spDef: 'SpD',
  speed: 'Spe'
};

export const TrainingScreen: React.FC<TrainingScreenProps> = ({
  pokemonList,
  activeTeamIds = [],
  initialPokemonId,
  onUpdatePokemon,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(() => {
    if (initialPokemonId) {
      const idx = pokemonList.findIndex((p) => p.id === initialPokemonId);
      if (idx >= 0) return idx;
    }
    return 0;
  });
  const [prevInitialPokemonId, setPrevInitialPokemonId] = useState<string | undefined>(initialPokemonId);
  const [saveToast, setSaveToast] = useState<boolean>(false);
  const [rosterSearchQuery, setRosterSearchQuery] = useState<string>('');
  const [moveSearchQuery, setMoveSearchQuery] = useState<string>('');

  if (initialPokemonId !== prevInitialPokemonId) {
    setPrevInitialPokemonId(initialPokemonId);
    if (initialPokemonId) {
      const idx = pokemonList.findIndex((p) => p.id === initialPokemonId);
      if (idx >= 0) setSelectedIndex(idx);
    }
  }

  const activePkmn = pokemonList[selectedIndex] || pokemonList[0];
  const isActiveInSquad = activePkmn ? activeTeamIds.includes(activePkmn.id) : false;
  const species = activePkmn ? POKEMON_ROSTER.find((s) => s.id === activePkmn.speciesId) : null;
  const calculatedStats = activePkmn && species ? calculateAllStats(activePkmn, species) : null;

  const totalEvs = activePkmn
    ? Object.values(activePkmn.evs).reduce((a, b) => a + b, 0)
    : 0;

  const triggerToast = () => {
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 2000);
  };

  const handleEvChange = (stat: StatName, value: number) => {
    if (!activePkmn) return;
    const currentVal = activePkmn.evs[stat];
    const diff = value - currentVal;
    if (totalEvs + diff > 66) return;

    const updated = {
      ...activePkmn,
      evs: {
        ...activePkmn.evs,
        [stat]: Math.min(32, Math.max(0, value))
      }
    };
    onUpdatePokemon(updated);
    triggerToast();
  };

  const handleFieldChange = (field: keyof CustomPokemon, value: any) => {
    if (!activePkmn) return;
    const updated = { ...activePkmn, [field]: value };
    onUpdatePokemon(updated);
    triggerToast();
  };

  const handleMoveChange = (moveIndex: number, moveId: string) => {
    if (!activePkmn || !species) return;
    const currentMoves = [...(activePkmn.moves || [])].slice(0, 4);
    while (currentMoves.length < 4) currentMoves.push('');

    // If moveId is chosen and already present in another slot, swap them
    const existingIndex = currentMoves.findIndex((m, i) => m === moveId && i !== moveIndex);
    if (existingIndex !== -1 && moveId) {
      currentMoves[existingIndex] = currentMoves[moveIndex] || '';
    }
    currentMoves[moveIndex] = moveId;

    // Deduplicate non-empty
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const m of currentMoves) {
      if (m && !seen.has(m) && species.learnset.includes(m)) {
        seen.add(m);
        unique.push(m);
      }
    }

    // Fill up to 4 unique moves from species learnset
    if (unique.length < 4) {
      for (const learnable of species.learnset) {
        if (!seen.has(learnable) && MOVES_DATABASE[learnable]) {
          seen.add(learnable);
          unique.push(learnable);
          if (unique.length >= 4) break;
        }
      }
    }

    handleFieldChange('moves', unique.slice(0, 4));
  };

  const applyEvPreset = (evs: StatBlock, suggestedNature?: string) => {
    if (!activePkmn) return;
    onUpdatePokemon({
      ...activePkmn,
      evs,
      nature: suggestedNature || activePkmn.nature,
    });
    triggerToast();
  };

  return (
    <div className="animate-in" style={{ padding: '0.25rem 0 1.5rem', height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 900, margin: 0, letterSpacing: '0.01em' }}>Stat Point (SP) & Moveset Lab</h2>
          <span style={{ fontSize: '0.75rem', color: 'var(--z-muted, #94a3b8)', fontWeight: 600 }}>1 SP = +1 Stat at Level 50 (Max 32 per stat · 66 Total)</span>
        </div>
        {saveToast && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', backgroundColor: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', padding: '0.35rem 0.85rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700 }}>
            <Check size={14} /> Saved!
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 3fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left Column: Select Roster Member */}
        <div className="glass-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.75rem' }}>Select Pokémon</h3>
          <div style={{ position: 'relative', marginBottom: '1rem' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search roster..."
              value={rosterSearchQuery}
              onChange={e => setRosterSearchQuery(e.target.value)}
              className="input-base"
              style={{ paddingLeft: '1.75rem', fontSize: '0.75rem', width: '100%' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 'calc(100vh - 220px)', overflowY: 'auto', paddingRight: '0.5rem' }}>
            {pokemonList.filter(pkmn => {
              if (!rosterSearchQuery.trim()) return true;
              const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
              const q = rosterSearchQuery.toLowerCase();
              return (
                (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
                (spec && spec.name.toLowerCase().includes(q)) ||
                (spec && spec.types.some(t => t.toLowerCase().includes(q)))
              );
            }).map((pkmn) => {
              // We need the original index in pokemonList for setSelectedIndex
              const originalIdx = pokemonList.findIndex(p => p.id === pkmn.id);
              const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
              const isActive = originalIdx === selectedIndex;
              const inSquad = activeTeamIds.includes(pkmn.id);
              return (
                <div
                  key={pkmn.id}
                  onClick={() => setSelectedIndex(originalIdx)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem',
                    backgroundColor: isActive ? 'rgba(99, 102, 241, 0.2)' : 'rgba(0, 0, 0, 0.4)',
                    border: `1px solid ${isActive ? 'var(--primary)' : 'var(--border-glass)'}`,
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    transition: 'var(--transition)'
                  }}
                >
                  <img src={spec?.spriteUrl} alt={spec?.name} style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 700, color: isActive ? 'var(--text-bright)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pkmn.nickname || spec?.name}
                      </span>
                      <span style={{ fontSize: '9px', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: inSquad ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.12)', color: inSquad ? '#38bdf8' : '#94a3b8', flexShrink: 0 }}>
                        {inSquad ? 'SQUAD' : 'BOX'}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{pkmn.ability} · {pkmn.nature}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Training Customizer */}
        {activePkmn && species ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', padding: '1.5rem' }}>
              <img src={species.spriteUrl} alt={species.name} style={{ width: '80px', height: '80px', objectFit: 'contain', filter: 'drop-shadow(0 0 10px rgba(99, 102, 241, 0.3))' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <input
                  type="text"
                  value={activePkmn.nickname || ''}
                  onChange={(e) => handleFieldChange('nickname', e.target.value)}
                  className="input-base"
                  style={{ fontSize: '1.2rem', fontWeight: 800, padding: '0.5rem 1rem', width: '250px' }}
                  placeholder="Nickname"
                />
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {species.types.map((t) => (
                    <span key={t} className={`type-tag type-${t.toLowerCase()}`} style={{ fontSize: '0.65rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: '1rem', textTransform: 'uppercase', letterSpacing: '1px' }}>
                      {t}
                    </span>
                  ))}
                  <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '1rem', background: isActiveInSquad ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.15)', color: isActiveInSquad ? '#38bdf8' : '#cbd5e1' }}>
                    {isActiveInSquad ? 'ACTIVE SQUAD' : 'PC BOX'}
                  </span>
                </div>
              </div>
            </div>

            {/* Config Selectors: Nature, Ability, & Held Item */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Nature</label>
                <select
                  value={activePkmn.nature}
                  onChange={(e) => handleFieldChange('nature', e.target.value)}
                  className="input-base"
                  style={{ width: '100%' }}
                >
                  {NATURES.map((n) => (
                    <option key={n.name} value={n.name}>
                      {n.name} {n.plus && n.minus ? `(+${STAT_SHORT[n.plus]}, -${STAT_SHORT[n.minus]})` : '(Neutral)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Ability</label>
                <select
                  value={activePkmn.ability}
                  onChange={(e) => handleFieldChange('ability', e.target.value)}
                  className="input-base"
                  style={{ width: '100%' }}
                >
                  {species.abilities.map((ab) => (
                    <option key={ab} value={ab}>
                      {ab}
                    </option>
                  ))}
                </select>
              </div>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Held Item</label>
                <ItemSelect
                  value={activePkmn.item}
                  onChange={(itemId) => handleFieldChange('item', itemId)}
                  takenItemMap={
                    isActiveInSquad
                      ? pokemonList
                          .filter((m) => activeTeamIds.includes(m.id) && m.id !== activePkmn.id)
                          .reduce((acc, teammate) => {
                            if (teammate.item && teammate.item !== 'none') {
                              const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                              acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                            }
                            return acc;
                          }, {} as Record<string, string>)
                      : {}
                  }
                  enforceItemClause={isActiveInSquad}
                />
              </div>
            </div>

            {/* Learnable Moves Customizer */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={18} color="var(--accent-amber)" /> Learnable Moveset ({species.learnset.length} Reg M-C Moves)
                </h3>
                <div style={{ position: 'relative', minWidth: '190px' }}>
                  <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={moveSearchQuery}
                    onChange={(e) => setMoveSearchQuery(e.target.value)}
                    placeholder="Filter moves or type..."
                    className="input-base"
                    style={{ width: '100%', padding: '5px 10px 5px 28px', fontSize: '0.78rem' }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                {[0, 1, 2, 3].map((mIdx) => {
                  const currentMoveId = activePkmn.moves[mIdx] || '';
                  const moveData = MOVES_DATABASE[currentMoveId];
                  const q = moveSearchQuery.trim().toLowerCase();
                  const filteredLearnset = q
                    ? species.learnset.filter((mId) => {
                        if (mId === currentMoveId) return true;
                        const mObj = MOVES_DATABASE[mId];
                        return Boolean(
                          mObj &&
                            (mObj.name.toLowerCase().includes(q) ||
                              mObj.type.toLowerCase().includes(q) ||
                              mObj.category.toLowerCase().includes(q))
                        );
                      })
                    : species.learnset;
                  return (
                    <div key={mIdx} style={{ backgroundColor: 'rgba(0,0,0,0.4)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-glass)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Move Slot {mIdx + 1}</label>
                        {moveData && (
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8' }}>
                            {moveData.type} · {moveData.category === 'Physical' ? 'Phys' : moveData.category === 'Special' ? 'Spec' : 'Status'} · {moveData.power ? `${moveData.power} BP` : '—'} · {moveData.maxPp} PP
                          </span>
                        )}
                      </div>
                      <select
                        value={currentMoveId}
                        onChange={(e) => handleMoveChange(mIdx, e.target.value)}
                        className="input-base"
                        style={{ width: '100%', marginBottom: '0.5rem' }}
                      >
                        <option value="">-- Select Move --</option>
                        {filteredLearnset.map((mId) => {
                          const mObj = MOVES_DATABASE[mId];
                          const otherSlot = activePkmn.moves.findIndex((m, i) => m === mId && i !== mIdx);
                          const isOther = otherSlot !== -1;
                          const suffix = isOther ? ` [Slot ${otherSlot + 1}]` : '';
                          const catTag = mObj ? (mObj.category === 'Physical' ? 'Phys' : mObj.category === 'Special' ? 'Spec' : 'Stat') : '';
                          return (
                            <option key={mId} value={mId}>
                              {mObj ? `${mObj.name} — ${mObj.type} · ${catTag} · ${mObj.power ? mObj.power + ' BP' : 'Status'}${suffix}` : mId}
                            </option>
                          );
                        })}
                      </select>
                      {moveData && (
                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.4 }}>{moveData.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* EV Stat Spread Customizer */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                  <Dumbbell size={18} color="var(--primary)" /> Stat Points (SP) Spread (Lv. 50)
                </h3>
                <span style={{ 
                  padding: '0.3rem 0.85rem', 
                  borderRadius: '999px', 
                  fontSize: '0.75rem', 
                  fontWeight: 800,
                  backgroundColor: totalEvs > 66 ? 'rgba(244, 63, 94, 0.2)' : 'rgba(56, 189, 248, 0.15)',
                  color: totalEvs > 66 ? '#fb7185' : '#38bdf8',
                  border: `1px solid ${totalEvs > 66 ? 'rgba(244, 63, 94, 0.45)' : 'rgba(56, 189, 248, 0.4)'}`
                }}>
                  SP Total: {totalEvs} / 66
                </span>
              </div>

              {/* 1-Click SP Presets */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.1rem' }}>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 }, 'Jolly')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  <Zap size={12} color="#38bdf8" /> Phys Sweeper (32 Atk / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 }, 'Timid')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  <Zap size={12} color="#a855f7" /> Spec Sweeper (32 SpA / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 }, 'Adamant')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  Bulky Attacker (32 HP / 32 Atk)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 0, defense: 17, spAtk: 0, spDef: 17, speed: 0 }, 'Calm')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  Support Tank (32 HP / 17 Def / 17 SpD)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 })}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(244, 63, 94, 0.12)', border: '1px solid rgba(244, 63, 94, 0.35)', color: '#fda4af', cursor: 'pointer' }}
                >
                  <RotateCcw size={12} /> Reset (0)
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.45fr 1.8fr 1.25fr', gap: '1rem', padding: '0 0.5rem 0.5rem', borderBottom: '1px solid var(--border-glass)', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                  <span>Stat</span>
                  <span>Base</span>
                  <span>SP (0–32)</span>
                  <span style={{ textAlign: 'right' }}>Lv.50 Stat</span>
                </div>

                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatName[]).map(
                  (statKey) => {
                    const evVal = activePkmn.evs[statKey];
                    const finalVal = calculatedStats ? calculatedStats[statKey] : 0;
                    const baseVal = species.baseStats[statKey];
                    const currentNature = NATURES.find(n => n.name === activePkmn.nature);
                    const isPlus = currentNature?.plus === statKey;
                    const isMinus = currentNature?.minus === statKey;
                    const maxRef = statKey === 'hp' ? 260 : 220;
                    const barPct = Math.min(100, Math.round((finalVal / maxRef) * 100));
                    const barColor =
                      barPct >= 75 ? '#34d399' : barPct >= 50 ? '#38bdf8' : barPct >= 35 ? '#fbbf24' : '#f43f5e';

                    return (
                      <div key={statKey} style={{ display: 'grid', gridTemplateColumns: '1fr 0.45fr 1.8fr 1.25fr', gap: '1rem', alignItems: 'center', padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 'var(--radius-md)' }}>
                        <span style={{ fontSize: '0.85rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {STAT_LABELS[statKey]}
                          {isPlus && <span title="Boosted by Nature"><ArrowUp size={14} color="#f43f5e" /></span>}
                          {isMinus && <span title="Reduced by Nature"><ArrowDown size={14} color="#3b82f6" /></span>}
                        </span>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{baseVal}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <input
                            type="range"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value))}
                            className="ev-range-slider"
                            style={{ flex: 1, ['--fill-pct' as any]: `${(evVal / 32) * 100}%` }}
                          />
                          <input
                            type="number"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value) || 0)}
                            className="input-base"
                            style={{ width: '60px', textAlign: 'center', padding: '0.25rem' }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.6rem' }}>
                          <div style={{ flex: 1, height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${barPct}%`, height: '100%', background: barColor, borderRadius: '999px', transition: 'width 0.2s ease' }} />
                          </div>
                          <span style={{ minWidth: '34px', textAlign: 'right', fontSize: '1.05rem', fontWeight: 800, color: isPlus ? '#fda4af' : isMinus ? '#93c5fd' : 'var(--primary)' }}>
                            {finalVal}
                          </span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
            <p style={{ color: 'var(--text-muted)' }}>Select a Pokémon from the left sidebar to edit EVs, movesets, and natures.</p>
          </div>
        )}
      </div>
    </div>
  );
};
