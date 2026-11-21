import React, { useState } from 'react';
import type { CustomPokemon, PlayerTeam } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';

import {
  Package,
  Plus,
  Trash2,
  Shield,
  Edit2,
  Search,
  X,
  Download,
  Upload,
  Copy,
  Check,
  FileText,
  AlertTriangle,
  Dumbbell,
  Sparkles
} from 'lucide-react';
import { ItemSelect } from './ItemSelect';
import { exportTeamToShowdown, parseShowdownText, validateRegMCTeam } from '../utils/showdownParser';

function createPokemonInstanceId(): string {
  return `pkmn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}


interface BoxesScreenProps {
  activeTeam: CustomPokemon[];
  pcBox: CustomPokemon[];
  teams?: PlayerTeam[];
  onUpdateTeam: (team: CustomPokemon[]) => void;
  onUpdatePcBox: (box: CustomPokemon[]) => void;
  onUpdateTeams?: (teams: PlayerTeam[]) => void;
  onBackToMenu: () => void;
  onTrainPokemon?: (pokemonId: string) => void;
}

const ROSTER_FILTERS = ['ALL', 'MEGA', 'Dragon', 'Fairy', 'Steel', 'Fire', 'Water', 'Electric', 'Grass', 'Fighting', 'Ghost', 'Psychic', 'Dark', 'Ground', 'Flying', 'Ice'];

export const BoxesScreen: React.FC<BoxesScreenProps> = ({
  activeTeam,
  pcBox,
  teams: initialTeams,
  onUpdateTeam,
  onUpdatePcBox,
  onUpdateTeams,
  onTrainPokemon,
}) => {
  const [battleTeams, setBattleTeams] = useState<PlayerTeam[]>(() => {
    if (initialTeams && initialTeams.length > 0) return initialTeams;
    return [{ playerId: 'player', name: 'Team 1 (Active)', pokemon: activeTeam }];
  });

  const [activeTeamIdx, setActiveTeamIdx] = useState<number>(0);
  const [selectedSlot, setSelectedSlot] = useState<{ id?: string, index?: number, location: 'TEAM' | 'BOX' } | null>(null);
  
  // Drag and drop state
  const [draggedSlot, setDraggedSlot] = useState<{ id?: string, index?: number, location: 'TEAM' | 'BOX' } | null>(null);

  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showShowdownModal, setShowShowdownModal] = useState<boolean>(false);
  const [showdownTab, setShowdownTab] = useState<'import' | 'export'>('import');
  const [showdownPasteInput, setShowdownPasteInput] = useState<string>('');
  const [importStatus, setImportStatus] = useState<{
    successCount?: number;
    warnings?: string[];
    skipped?: string[];
    error?: string;
  } | null>(null);
  const [copiedExport, setCopiedExport] = useState<boolean>(false);
  const [quickCopied, setQuickCopied] = useState<boolean>(false);

  const [rosterSearchQuery, setRosterSearchQuery] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<string>('ALL');
  const [boxSearchQuery, setBoxSearchQuery] = useState<string>('');
  const [editingTeamNameIdx, setEditingTeamNameIdx] = useState<number | null>(null);
  const [newTeamNameInput, setNewTeamNameInput] = useState<string>('');

  const currentTeam = battleTeams[activeTeamIdx] || battleTeams[0];
  const currentTeamPokemon = currentTeam ? currentTeam.pokemon : [];

  // Reg M-C Legality validation & Mega Stone count for active team
  const regValidation = validateRegMCTeam(currentTeamPokemon);
  let megaCapableCount = 0;
  currentTeamPokemon.forEach((p) => {
    const spec = POKEMON_ROSTER.find((s) => s.id === p.speciesId);
    if (spec?.megaForm) {
      const forms = Array.isArray(spec.megaForm) ? spec.megaForm : [spec.megaForm];
      if (forms.some((f) => f.megaStoneId === p.item)) megaCapableCount++;
    }
  });

  const handleQuickExportPokepaste = async () => {
    const text = exportTeamToShowdown(currentTeamPokemon);
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setQuickCopied(true);
        window.setTimeout(() => setQuickCopied(false), 2200);
        return;
      }
    } catch {
      // Fall back to opening the export modal with textarea
    }
    setShowdownTab('export');
    setCopiedExport(false);
    setShowShowdownModal(true);
  };

  // Sync state upward
  const syncTeamState = (newTeamPkmn: CustomPokemon[], newTeamsState?: PlayerTeam[]) => {
    onUpdateTeam(newTeamPkmn);
    const updatedTeams = newTeamsState || battleTeams.map((t, idx) => (idx === activeTeamIdx ? { ...t, pokemon: newTeamPkmn } : t));
    setBattleTeams(updatedTeams);
    if (onUpdateTeams) onUpdateTeams(updatedTeams);
  };

  const handleCreateNewTeam = () => {
    const newTeam: PlayerTeam = {
      playerId: 'player',
      name: `Team ${battleTeams.length + 1}`,
      pokemon: []
    };
    const nextTeams = [...battleTeams, newTeam];
    setBattleTeams(nextTeams);
    setActiveTeamIdx(nextTeams.length - 1);
    syncTeamState([], nextTeams);
  };

  const handleSelectTeam = (idx: number) => {
    setActiveTeamIdx(idx);
    setSelectedSlot(null);
    onUpdateTeam(battleTeams[idx]?.pokemon || []);
  };

  const handleDeleteTeam = (idx: number) => {
    if (battleTeams.length <= 1) return;
    const teamToDelete = battleTeams[idx];
    if (teamToDelete.pokemon.length > 0) {
      onUpdatePcBox([...pcBox, ...teamToDelete.pokemon]);
    }
    const nextTeams = battleTeams.filter((_, i) => i !== idx);
    const nextActiveIdx = Math.max(0, activeTeamIdx >= nextTeams.length ? nextTeams.length - 1 : activeTeamIdx);
    setBattleTeams(nextTeams);
    setActiveTeamIdx(nextActiveIdx);
    syncTeamState(nextTeams[nextActiveIdx].pokemon, nextTeams);
  };

  const handleRenameTeam = (idx: number) => {
    if (!newTeamNameInput.trim()) return;
    const nextTeams = battleTeams.map((t, i) => (i === idx ? { ...t, name: newTeamNameInput.trim() } : t));
    setBattleTeams(nextTeams);
    if (onUpdateTeams) onUpdateTeams(nextTeams);
    setEditingTeamNameIdx(null);
  };

  const performSwap = (source: { id?: string, index?: number, location: 'TEAM' | 'BOX' }, target: { id?: string, index?: number, location: 'TEAM' | 'BOX' }) => {
    if (source.location === target.location && source.index === target.index && source.id === target.id) {
      return;
    }

    if (source.location === 'TEAM' && target.location === 'TEAM') {
      if (source.index !== undefined && target.index !== undefined) {
        const nextTeam = [...currentTeamPokemon];
        const temp = nextTeam[source.index];
        nextTeam[source.index] = nextTeam[target.index];
        nextTeam[target.index] = temp;
        syncTeamState(nextTeam.filter(Boolean));
      }
      return;
    }

    if (source.location === 'BOX' && target.location === 'BOX') {
      return;
    }

    const teamIndex = target.location === 'TEAM' ? target.index : source.index;
    const boxId = target.location === 'BOX' ? target.id : source.id;
    
    if (teamIndex === undefined) return;

    const newTeam = [...currentTeamPokemon];
    let newBox = [...pcBox];

    const teamMon = currentTeamPokemon[teamIndex];
    const boxMonIdx = pcBox.findIndex(p => p.id === boxId);
    const boxMon = boxMonIdx >= 0 ? pcBox[boxMonIdx] : null;

    if (boxMon) {
      newTeam[teamIndex] = boxMon;
      newBox.splice(boxMonIdx, 1);
      if (teamMon) newBox.push(teamMon);
    } else if (teamMon && !boxMon) {
      newTeam.splice(teamIndex, 1);
      newBox.push(teamMon);
    }

    syncTeamState(newTeam.filter(Boolean));
    onUpdatePcBox(newBox);
  };

  const handleSlotClick = (location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    if (!selectedSlot) {
      setSelectedSlot({ location, index, id: pkmnId });
      return;
    }

    if (selectedSlot.location === location && selectedSlot.index === index && selectedSlot.id === pkmnId) {
      setSelectedSlot(null);
      return;
    }

    performSwap(selectedSlot, { location, index, id: pkmnId });
    setSelectedSlot(null);
  };

  // Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    setDraggedSlot({ location, index, id: pkmnId });
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); // Necessary to allow dropping
  };

  const handleDrop = (e: React.DragEvent, location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    e.preventDefault();
    if (!draggedSlot) return;
    performSwap(draggedSlot, { location, index, id: pkmnId });
    setDraggedSlot(null);
  };

  const handleDragEnd = () => {
    setDraggedSlot(null);
  };

  const handleItemChange = (pkmnId: string, location: 'TEAM' | 'BOX', itemId: string) => {
    if (location === 'TEAM') {
      const nextTeam = currentTeamPokemon.map((p) => (p.id === pkmnId ? { ...p, item: itemId } : p));
      syncTeamState(nextTeam);
    } else {
      const nextBox = pcBox.map((p) => (p.id === pkmnId ? { ...p, item: itemId } : p));
      onUpdatePcBox(nextBox);
    }
  };

  const handleDeleteFromBox = (pkmnId: string) => {
    onUpdatePcBox(pcBox.filter((p) => p.id !== pkmnId));
    if (selectedSlot?.id === pkmnId) setSelectedSlot(null);
  };

  const handleAddFromRoster = (speciesId: string) => {
    const spec = POKEMON_ROSTER.find((s) => s.id === speciesId);
    if (!spec) return;

    const newPkmn: CustomPokemon = {
      id: createPokemonInstanceId(),
      speciesId: spec.id,
      nickname: spec.name,
      level: 50,
      item: spec.megaForm ? (Array.isArray(spec.megaForm) ? spec.megaForm[0].megaStoneId : spec.megaForm.megaStoneId) : 'none',
      ability: spec.abilities[0] || 'Overgrow',
      nature: 'Adamant',
      evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 },
      moves: Array.from(new Set(spec.learnset)).slice(0, 4)
    };

    onUpdatePcBox([...pcBox, newPkmn]);
    setShowAddModal(false);
  };

  const selectedObject = selectedSlot?.id 
    ? (selectedSlot.location === 'TEAM' 
        ? currentTeamPokemon.find(p => p.id === selectedSlot.id) 
        : pcBox.find(p => p.id === selectedSlot.id))
    : null;
    
  const selectedSpecies = selectedObject ? POKEMON_ROSTER.find(s => s.id === selectedObject.speciesId) : null;

  return (
    <div className="boxes-scene animate-in">
      <div className="boxes-header">
        <h2 className="boxes-title">
          <Package size={28} /> Box & Team Manager
        </h2>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn-ghost flex items-center gap-2 border border-white/10"
            onClick={handleQuickExportPokepaste}
            disabled={currentTeamPokemon.length === 0}
            title="Copy active team as Showdown Pokepaste"
          >
            {quickCopied ? <Check size={16} color="#34d399" /> : <Copy size={16} />}
            {quickCopied ? 'Copied!' : 'Export Pokepaste'}
          </button>
          <button 
            className="btn-ghost flex items-center gap-2 border border-white/10"
            onClick={() => {
              setShowdownTab('import');
              setImportStatus(null);
              setCopiedExport(false);
              setShowShowdownModal(true);
            }}
          >
            <FileText size={16} /> Showdown Import / Export
          </button>
          <button className="btn-primary" onClick={() => setShowAddModal(true)}>
            <Plus size={18} /> Add to PC Box
          </button>
        </div>
      </div>

      <div className="boxes-workspace">
        {/* TEAM PANE */}
        <div className="team-pane">
          <div className="team-tabs">
            {battleTeams.map((team, idx) => {
              const isActive = idx === activeTeamIdx;
              const isEditing = editingTeamNameIdx === idx;
              return (
                <div key={idx} className={`team-tab ${isActive ? 'active' : ''}`} onClick={() => handleSelectTeam(idx)}>
                  {isEditing ? (
                    <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                      <input
                        type="text"
                        value={newTeamNameInput}
                        onChange={(e) => setNewTeamNameInput(e.target.value)}
                        className="input-base text-xs py-1 px-2"
                        autoFocus
                      />
                      <button className="text-accent-emerald font-bold text-xs" onClick={() => handleRenameTeam(idx)}>Save</button>
                    </div>
                  ) : (
                    <>
                      <Shield size={14} />
                      {team.name}
                      <button className="btn-ghost" onClick={(e) => { e.stopPropagation(); setEditingTeamNameIdx(idx); setNewTeamNameInput(team.name); }}>
                        <Edit2 size={12} />
                      </button>
                      {battleTeams.length > 1 && (
                        <button className="btn-ghost" onClick={(e) => { e.stopPropagation(); handleDeleteTeam(idx); }}>
                          <Trash2 size={12} color="#f43f5e" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <button className="btn-ghost text-xs" onClick={handleCreateNewTeam}>
              <Plus size={14} /> New Team
            </button>
          </div>

          {/* Squad Status & Reg M-C Legality Banner */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px 12px', borderRadius: '10px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', letterSpacing: '0.04em' }}>
                SQUAD ({currentTeamPokemon.length}/6)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {megaCapableCount > 0 && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 800, background: 'rgba(232, 121, 249, 0.14)', border: '1px solid rgba(232, 121, 249, 0.4)', color: '#f0abfc' }}>
                    <Sparkles size={11} /> {megaCapableCount} Mega ({megaCapableCount > 1 ? '1/Battle' : 'Ready'})
                  </span>
                )}
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '10px',
                    fontWeight: 800,
                    background: regValidation.valid ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.16)',
                    border: `1px solid ${regValidation.valid ? 'rgba(16, 185, 129, 0.4)' : 'rgba(244, 63, 94, 0.45)'}`,
                    color: regValidation.valid ? '#34d399' : '#fda4af',
                  }}
                >
                  {regValidation.valid ? <Check size={11} /> : <AlertTriangle size={11} />}
                  {regValidation.valid
                    ? 'Reg M-C Legal'
                    : `Reg M-C: ${regValidation.errors.length} Issue${regValidation.errors.length > 1 ? 's' : ''}`}
                </span>
              </div>
            </div>
            {(regValidation.errors.length > 0 || regValidation.warnings.length > 0) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                {regValidation.errors.map((err, idx) => (
                  <span
                    key={`err-${idx}`}
                    title={err}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '10px',
                      fontWeight: 700,
                      background: 'rgba(244, 63, 94, 0.14)',
                      border: '1px solid rgba(244, 63, 94, 0.35)',
                      color: '#fda4af',
                    }}
                  >
                    <AlertTriangle size={10} /> {err}
                  </span>
                ))}
                {regValidation.warnings.map((warn, idx) => (
                  <span
                    key={`warn-${idx}`}
                    title={warn}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '10px',
                      fontWeight: 700,
                      background: 'rgba(245, 158, 11, 0.14)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#fcd34d',
                    }}
                  >
                    <AlertTriangle size={10} /> {warn}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card team-slots-container">
            {[0, 1, 2, 3, 4, 5].map(slotIdx => {
              const pkmn = currentTeamPokemon[slotIdx];
              const spec = pkmn ? POKEMON_ROSTER.find(s => s.id === pkmn.speciesId) : null;
              const isSelected = selectedSlot?.location === 'TEAM' && selectedSlot.index === slotIdx;
              const isDragging = draggedSlot?.location === 'TEAM' && draggedSlot.index === slotIdx;

              if (pkmn && spec) {
                return (
                  <div 
                    key={pkmn.id} 
                    className={`team-slot ${isSelected ? 'selected' : ''} ${isDragging ? 'opacity-50' : ''}`}
                    onClick={() => handleSlotClick('TEAM', slotIdx, pkmn.id)}
                    draggable
                    onDragStart={(e) => handleDragStart(e, 'TEAM', slotIdx, pkmn.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, 'TEAM', slotIdx, pkmn.id)}
                    onDragEnd={handleDragEnd}
                  >
                    <img src={spec.spriteUrl} alt={spec.name} className="slot-sprite" draggable={false} />
                    <div className="slot-info" style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <div className="slot-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {pkmn.nickname || spec.name}
                        </div>
                        {onTrainPokemon && (
                          <button
                            type="button"
                            title="Train SP & Moves"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTrainPokemon(pkmn.id);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '2px 7px',
                              borderRadius: '6px',
                              fontSize: '10px',
                              fontWeight: 700,
                              background: 'rgba(56, 189, 248, 0.14)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              color: '#38bdf8',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Dumbbell size={11} /> Train
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        {pkmn.ability} · {pkmn.nature}
                      </div>
                      <div className="slot-item" onClick={(e) => e.stopPropagation()}>
                        <ItemSelect
                          value={pkmn.item}
                          onChange={(itemId) => handleItemChange(pkmn.id, 'TEAM', itemId)}
                          takenItemMap={currentTeamPokemon.reduce((acc, teammate) => {
                            if (teammate.id !== pkmn.id && teammate.item && teammate.item !== 'none') {
                              const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                              acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                            }
                            return acc;
                          }, {} as Record<string, string>)}
                          enforceItemClause={true}
                        />
                      </div>
                    </div>
                  </div>
                );
              } else {
                return (
                  <div 
                    key={`empty_${slotIdx}`} 
                    className={`team-slot empty ${isSelected ? 'selected' : ''}`} 
                    onClick={() => handleSlotClick('TEAM', slotIdx)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, 'TEAM', slotIdx)}
                  >
                    <span>Empty Slot {slotIdx + 1}</span>
                  </div>
                );
              }
            })}
          </div>
        </div>

        {/* BOX PANE */}
        <div className="box-pane">
          <div className="glass-card flex-1 flex flex-col gap-4">
            <div className="box-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 className="font-bold text-lg">PC Storage ({pcBox.length})</h3>
                <p className="text-xs text-muted">Select or Drag a Pokémon to a team slot to swap.</p>
              </div>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search PC Box..."
                  value={boxSearchQuery}
                  onChange={e => setBoxSearchQuery(e.target.value)}
                  className="input-base"
                  style={{ paddingLeft: '1.75rem', fontSize: '0.75rem', width: '200px' }}
                />
              </div>
            </div>
            
            <div className="box-grid">
              {pcBox.filter(pkmn => {
                if (!boxSearchQuery.trim()) return true;
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const q = boxSearchQuery.toLowerCase();
                return (
                  (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
                  (spec && spec.name.toLowerCase().includes(q)) ||
                  (spec && spec.types.some(t => t.toLowerCase().includes(q)))
                );
              }).map(pkmn => {
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const isSelected = selectedSlot?.location === 'BOX' && selectedSlot.id === pkmn.id;
                const isDragging = draggedSlot?.location === 'BOX' && draggedSlot.id === pkmn.id;

                return (
                  <div 
                    key={pkmn.id} 
                    className={`box-mon ${isSelected ? 'selected' : ''} ${isDragging ? 'opacity-50 scale-95' : ''}`} 
                    onClick={() => handleSlotClick('BOX', undefined, pkmn.id)}
                    draggable
                    onDragStart={(e) => handleDragStart(e, 'BOX', undefined, pkmn.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, 'BOX', undefined, pkmn.id)}
                    onDragEnd={handleDragEnd}
                  >
                    <img src={spec?.spriteUrl} alt={spec?.name} className="box-mon-sprite" draggable={false} />
                    <span className="box-mon-name">{pkmn.nickname || spec?.name}</span>
                    {pkmn.item !== 'none' && <div className="box-mon-item-indicator">•</div>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Bar / Inspector */}
          <div className="action-bar glass-panel" style={{ flexWrap: 'wrap', gap: '12px' }}>
            {selectedObject && selectedSpecies ? (
              <>
                <div className="selected-mon-preview" style={{ gap: '12px' }}>
                  <img src={selectedSpecies.spriteUrl} alt={selectedSpecies.name} className="w-12 h-12 object-contain" />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="font-bold">{selectedObject.nickname || selectedSpecies.name}</span>
                      <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: selectedSlot?.location === 'TEAM' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.16)', color: selectedSlot?.location === 'TEAM' ? '#38bdf8' : '#cbd5e1' }}>
                        {selectedSlot?.location === 'TEAM' ? 'In Squad' : 'PC Box'}
                      </span>
                    </div>
                    <div className="text-xs text-muted" style={{ marginTop: '2px' }}>
                      {selectedObject.ability} · {selectedObject.nature} · {(selectedObject.moves || []).slice(0, 4).map((m) => MOVES_DATABASE[m]?.name || m).join(' / ')}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                  <div style={{ width: '190px' }}>
                    <ItemSelect
                      value={selectedObject.item}
                      onChange={(itemId) => handleItemChange(selectedObject.id, selectedSlot!.location, itemId)}
                      takenItemMap={selectedSlot?.location === 'TEAM' ? currentTeamPokemon.reduce((acc, teammate) => {
                        if (teammate.id !== selectedObject.id && teammate.item && teammate.item !== 'none') {
                          const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                          acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                        }
                        return acc;
                      }, {} as Record<string, string>) : {}}
                      enforceItemClause={selectedSlot?.location === 'TEAM'}
                    />
                  </div>

                  {onTrainPokemon && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', fontSize: '12px' }}
                      onClick={() => onTrainPokemon(selectedObject.id)}
                    >
                      <Dumbbell size={15} /> Train SP & Moves
                    </button>
                  )}
                  
                  {selectedSlot?.location === 'BOX' && (
                    <button className="btn-danger" onClick={() => handleDeleteFromBox(selectedObject.id)}>
                      <Trash2 size={16} /> Delete
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="text-sm text-muted px-2 w-full text-center">
                Select a Pokémon to inspect moves, change held item, or jump to SP & Move Training.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Roster Modal */}
      {showAddModal && (
        <div className="modal-overlay">
          <div className="modal-content animate-in">
            <div className="modal-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 className="font-bold text-xl">Add to PC Box — Regulation M-C Roster ({POKEMON_ROSTER.length})</h3>
                  <p className="text-sm text-muted">Select a Pokémon from the official Regulation M-C Dex</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      type="text"
                      placeholder="Search name or type..."
                      value={rosterSearchQuery}
                      onChange={e => setRosterSearchQuery(e.target.value)}
                      className="input-base pl-9 w-64"
                    />
                  </div>
                  <button className="btn-ghost" onClick={() => setShowAddModal(false)}>
                    <X size={24} />
                  </button>
                </div>
              </div>

              {/* Quick Filter Pills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {ROSTER_FILTERS.map((f) => {
                  const active = rosterFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setRosterFilter(f)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 800,
                        background: active ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255,255,255,0.06)',
                        border: `1px solid ${active ? '#38bdf8' : 'rgba(255,255,255,0.12)'}`,
                        color: active ? '#e0f2fe' : '#94a3b8',
                        cursor: 'pointer',
                      }}
                    >
                      {f === 'ALL' ? 'All' : f === 'MEGA' ? '✦ Mega Capable' : f}
                    </button>
                  );
                })}
              </div>
            </div>
            
            <div className="modal-body box-grid p-2">
              {POKEMON_ROSTER.filter(spec => {
                if (rosterFilter === 'MEGA' && !spec.megaForm) return false;
                if (rosterFilter !== 'ALL' && rosterFilter !== 'MEGA' && !spec.types.includes(rosterFilter as any)) return false;
                if (!rosterSearchQuery.trim()) return true;
                const q = rosterSearchQuery.toLowerCase();
                return spec.name.toLowerCase().includes(q) || spec.types.some(t => t.toLowerCase().includes(q));
              }).map(spec => (
                <div key={spec.id} className="box-mon" onClick={() => handleAddFromRoster(spec.id)}>
                  <img src={spec.spriteUrl} alt={spec.name} className="box-mon-sprite" />
                  <span className="box-mon-name">{spec.name}</span>
                  <div className="flex gap-1 mt-1 justify-center w-full">
                    {spec.types.slice(0, 2).map(t => (
                      <span key={t} className={`type-badge type-${t.toLowerCase()} text-[8px] px-1 py-0.5`}>{t}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Showdown Import / Export Modal */}
      {showShowdownModal && (
        <div className="modal-overlay">
          <div className="modal-content animate-in max-w-2xl w-full">
            <div className="modal-header">
              <div className="flex items-center gap-3">
                <FileText size={22} className="text-primary" />
                <div>
                  <h3 className="font-bold text-xl">Pokémon Showdown Integration</h3>
                  <p className="text-xs text-muted">Import PokéPastes or export your battle team to Showdown format</p>
                </div>
              </div>
              <button className="btn-ghost" onClick={() => setShowShowdownModal(false)}>
                <X size={24} />
              </button>
            </div>

            {/* Tab switchers */}
            <div className="flex border-b border-white/10 px-6 pt-2 gap-4">
              <button
                className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
                  showdownTab === 'import'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-white'
                }`}
                onClick={() => { setShowdownTab('import'); setImportStatus(null); }}
              >
                <Upload size={16} /> Import Paste
              </button>
              <button
                className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
                  showdownTab === 'export'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-white'
                }`}
                onClick={() => { setShowdownTab('export'); setCopiedExport(false); }}
              >
                <Download size={16} /> Export Team ({currentTeam.name})
              </button>
            </div>

            <div className="modal-body p-6 flex flex-col gap-4">
              {showdownTab === 'import' ? (
                <>
                  <p className="text-xs text-muted">
                    Paste standard Pokémon Showdown export text or PokéPaste below. 
                    EVs will automatically scale to the 0–32 system, moves will be validated, and species outside the 74-mon Regulation M-C roster will be reported.
                  </p>
                  
                  <textarea
                    rows={10}
                    value={showdownPasteInput}
                    onChange={(e) => setShowdownPasteInput(e.target.value)}
                    placeholder={`Rillaboom @ Miracle Seed\nAbility: Grassy Surge\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 Def\nAdamant Nature\n- Grassy Glide\n- Wood Hammer\n- Fake Out\n- Protect\n\nKingambit @ Leftovers\nAbility: Supreme Overlord\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 SpD\nAdamant Nature\n- Sucker Punch\n- Kowtow Cleave\n- Iron Head\n- Swords Dance`}
                    className="input-base font-mono text-xs p-3 leading-relaxed w-full resize-none bg-black/40 border border-white/10 rounded-lg text-slate-200"
                  />

                  {/* Feedback / status banner */}
                  {importStatus && (
                    <div className="flex flex-col gap-2 p-3 rounded-lg text-xs bg-black/30 border border-white/10">
                      {importStatus.successCount !== undefined && importStatus.successCount > 0 && (
                        <div className="text-emerald-400 font-bold flex items-center gap-2">
                          <Check size={16} /> Successfully parsed and imported {importStatus.successCount} Pokémon!
                        </div>
                      )}
                      {importStatus.error && (
                        <div className="text-rose-400 font-bold flex items-center gap-2">
                          <AlertTriangle size={16} /> {importStatus.error}
                        </div>
                      )}
                      {importStatus.skipped && importStatus.skipped.length > 0 && (
                        <div className="text-amber-400 flex flex-col gap-1">
                          <span className="font-bold">Skipped (Not in Regulation M-C Roster):</span>
                          <ul className="list-disc pl-5 text-slate-300">
                            {importStatus.skipped.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {importStatus.warnings && importStatus.warnings.length > 0 && (
                        <div className="text-blue-300 flex flex-col gap-1">
                          <span className="font-bold">Adjustments:</span>
                          <ul className="list-disc pl-5 text-slate-300">
                            {importStatus.warnings.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      className="btn-ghost"
                      onClick={() => setShowShowdownModal(false)}
                    >
                      Close
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => {
                        setImportStatus(null);
                        if (!showdownPasteInput.trim()) {
                          setImportStatus({ error: 'Paste is empty. Please paste your Pokémon Showdown export text.' });
                          return;
                        }
                        const result = parseShowdownText(showdownPasteInput);
                        if (result.pokemon.length === 0) {
                          setImportStatus({
                            error: 'No valid Pokémon found in the paste. Note: only Pokémon in the Regulation M-C roster can be imported.',
                            skipped: result.skipped,
                            warnings: result.warnings
                          });
                          return;
                        }
                        onUpdatePcBox([...pcBox, ...result.pokemon]);
                        setImportStatus({
                          successCount: result.pokemon.length,
                          warnings: result.warnings,
                          skipped: result.skipped
                        });
                      }}
                    >
                      Import into PC Box
                    </button>
                    <button
                      className="btn-primary"
                      onClick={() => {
                        setImportStatus(null);
                        if (!showdownPasteInput.trim()) {
                          setImportStatus({ error: 'Paste is empty. Please paste your Pokémon Showdown export text.' });
                          return;
                        }
                        const result = parseShowdownText(showdownPasteInput);
                        if (result.pokemon.length === 0) {
                          setImportStatus({
                            error: 'No valid Pokémon found in the paste. Note: only Pokémon in the Regulation M-C roster can be imported.',
                            skipped: result.skipped,
                            warnings: result.warnings
                          });
                          return;
                        }
                        const teamMons = result.pokemon.slice(0, 6);
                        const excessMons = result.pokemon.slice(6);
                        const newTeam: PlayerTeam = {
                          playerId: 'player',
                          name: `Showdown Team ${battleTeams.length + 1}`,
                          pokemon: teamMons
                        };
                        const nextTeams = [...battleTeams, newTeam];
                        setBattleTeams(nextTeams);
                        setActiveTeamIdx(nextTeams.length - 1);
                        syncTeamState(teamMons, nextTeams);
                        if (excessMons.length > 0) {
                          onUpdatePcBox([...pcBox, ...excessMons]);
                        }
                        setImportStatus({
                          successCount: result.pokemon.length,
                          warnings: result.warnings,
                          skipped: result.skipped
                        });
                      }}
                    >
                      Import as New Battle Team
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted">
                    This text can be pasted directly into Pokémon Showdown's teambuilder or PokéPaste.
                  </p>

                  <textarea
                    rows={12}
                    readOnly
                    value={exportTeamToShowdown(currentTeamPokemon) || '// No Pokémon in the active team to export.'}
                    className="input-base font-mono text-xs p-3 leading-relaxed w-full resize-none bg-black/40 border border-white/10 rounded-lg text-slate-200"
                  />

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-muted">
                      {currentTeamPokemon.length} Pokémon exported from "{currentTeam.name}"
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        className="btn-ghost"
                        onClick={() => setShowShowdownModal(false)}
                      >
                        Close
                      </button>
                      <button
                        className="btn-primary flex items-center gap-2"
                        onClick={async () => {
                          const text = exportTeamToShowdown(currentTeamPokemon);
                          if (!text) return;
                          try {
                            await navigator.clipboard.writeText(text);
                            setCopiedExport(true);
                            setTimeout(() => setCopiedExport(false), 2500);
                          } catch {
                            // clipboard fallback
                          }
                        }}
                        disabled={currentTeamPokemon.length === 0}
                      >
                        {copiedExport ? <Check size={16} /> : <Copy size={16} />}
                        {copiedExport ? 'Copied to Clipboard!' : 'Copy to Clipboard'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
