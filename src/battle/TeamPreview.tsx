import React from 'react';
import { ArrowLeft, Shield, Sparkles, Check } from 'lucide-react';
import type { BattleFormat, CustomPokemon } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { MOVES_DATABASE } from '../data/moves';
import { TypeBadge } from '../intro/TypeRing';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from './types';
import '../styles/battleview.css';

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

export const TeamPreview: React.FC<TeamPreviewProps> = ({
  format,
  playerTeam,
  requiredPicks,
  selectedPickIds,
  isWaitingForOpponentTeam,
  onTogglePick,
  onConfirm,
  onExit
}) => {
  const [timeLeft, setTimeLeft] = React.useState(90);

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

  return (
    <div className="tp-root">
      <div className="tp-bg-glow" aria-hidden />
      <div className="tp-bg-grid" aria-hidden />

      <div className="tp-shell">
        <header className="tp-header">
          <button className="bv-chip" onClick={onExit}>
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
              className={`tp-confirm-btn ${canConfirm ? 'ready' : ''}`}
              disabled={!canConfirm}
              onClick={() => onConfirm()}
            >
              <Sparkles size={16} />
              <span>Enter Arena ({selectedPickIds.length}/{requiredPicks})</span>
            </button>
          </div>
        </header>

        {isWaitingForOpponentTeam && (
          <div className="tp-waiting-banner">
            <span className="tp-spinner" />
            <span>Team locked in! Waiting for opponent to choose their Pokémon…</span>
          </div>
        )}

        <div className="tp-grid">
          {playerTeam.map((pkmn) => {
            const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
            const pickIndex = selectedPickIds.indexOf(pkmn.id);
            const isPicked = pickIndex !== -1;
            const isLead = isPicked && (format === 'Singles' ? pickIndex === 0 : pickIndex < 2);
            const primaryType = spec?.types[0] || 'Normal';
            const typeColor = TYPE_COLORS[primaryType] || '#6366f1';
            const itemObj = HELD_ITEMS.find((i) => i.id === pkmn.item);

            let slotLabel = '';
            if (isPicked) {
              slotLabel = format === 'Singles'
                ? (pickIndex === 0 ? 'LEAD' : `BENCH #${pickIndex}`)
                : (pickIndex < 2 ? `LEAD #${pickIndex + 1}` : `BENCH #${pickIndex - 1}`);
            }

            return (
              <button
                type="button"
                key={pkmn.id}
                className={`tp-card ${isPicked ? 'picked' : ''} ${isLead ? 'lead' : ''}`}
                style={{ ['--tc' as string]: typeColor }}
                onClick={() => onTogglePick(pkmn.id)}
              >
                <div className="tp-card-accent" />

                {isPicked && (
                  <div className={`tp-slot-badge ${isLead ? 'lead' : 'bench'}`}>
                    <Check size={12} strokeWidth={3} />
                    <span>{slotLabel}</span>
                  </div>
                )}

                <div className="tp-card-top">
                  <div className="tp-sprite-box">
                    <img
                      src={getSpriteUrls(pkmn.speciesId).front}
                      alt={spec?.name || pkmn.nickname}
                      onError={(e) => { if (spec?.spriteUrl) (e.currentTarget as HTMLImageElement).src = spec.spriteUrl; }}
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
                      <span><b>Item:</b> {itemObj?.name || 'None'}</span>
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
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
