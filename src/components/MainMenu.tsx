import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Calculator, Wrench, Play, ChevronRight, Dumbbell } from 'lucide-react';
import type { CustomPokemon } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from '../battle/types';
import { MultiplayerIcon, CpuBattleIcon, TeambuilderIcon } from '../app/icons';
import { useAppStore } from '../app/store';
import { playSfx } from '../audio/sfx';
import {
  GLIDE_EASE,
  INSTANT_TRANSITION,
  MICRO_SPRING,
  STAGE_CONTAINER,
  STAGE_ITEM,
} from '../motion/presets';

interface Props {
  onMultiplayer: () => void;
  onCpu: () => void;
  onQuickBattle?: () => void;
  onTeambuilder: () => void;
  onTraining?: () => void;
  onDamageCalc: () => void;
  teamCount: number;
  activeTeam?: CustomPokemon[];
  activeTeamName?: string;
}

const headerVariants = {
  hidden: { opacity: 0, y: -8 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.26, ease: GLIDE_EASE },
  },
};

const stageVariants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, delay: 0.05, ease: GLIDE_EASE },
  },
};

interface ModeRowProps {
  id: string;
  title: string;
  sub: string;
  meta?: string;
  icon: React.ReactNode;
  reduced: boolean;
  onClick: () => void;
}

const MenuRow: React.FC<ModeRowProps> = ({ id, title, sub, meta, icon, reduced, onClick }) => {
  const handleActivate = () => {
    playSfx('select');
    onClick();
  };

  return (
    <motion.button
      type="button"
      variants={reduced ? undefined : STAGE_ITEM}
      id={id}
      className="menu-row"
      onClick={handleActivate}
      whileHover={reduced ? undefined : { x: 4 }}
      whileTap={reduced ? undefined : { scale: 0.99 }}
      transition={reduced ? INSTANT_TRANSITION : MICRO_SPRING}
    >
      <span className="menu-row-icon" aria-hidden="true">{icon}</span>
      <span className="menu-row-body">
        <span className="menu-row-top">
          <strong>{title}</strong>
          {meta && <span className="menu-row-meta">{meta}</span>}
        </span>
        <small>{sub}</small>
      </span>
      <ChevronRight className="menu-row-arrow" size={18} strokeWidth={2.4} aria-hidden="true" />
    </motion.button>
  );
};

const PokeballMark: React.FC = () => (
  <svg className="menu-brand-mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="16" fill="#ffffff" stroke="#14171f" strokeWidth="2.5" />
    <path d="M2 18a16 16 0 0 1 32 0H2Z" fill="#e03a3e" stroke="#14171f" strokeWidth="2.5" strokeLinejoin="round" />
    <line x1="2" y1="18" x2="34" y2="18" stroke="#14171f" strokeWidth="2.5" />
    <circle cx="18" cy="18" r="5" fill="#ffffff" stroke="#14171f" strokeWidth="2.5" />
    <circle cx="18" cy="18" r="1.8" fill="#14171f" />
  </svg>
);

const getItemLabel = (itemId?: string) => {
  if (!itemId || itemId === 'none') return 'No item';
  return HELD_ITEMS.find((it) => it.id === itemId)?.name || itemId.replace(/_/g, ' ');
};

export const MainMenu: React.FC<Props> = ({
  onMultiplayer,
  onCpu,
  onQuickBattle,
  onTeambuilder,
  onTraining,
  onDamageCalc,
  teamCount,
  activeTeam = [],
  activeTeamName = 'Alpha Squad',
}) => {
  const osReduced = useReducedMotion();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const reduced = Boolean(osReduced || storeReduced);

  const handleSlotClick = () => {
    playSfx('select');
    if (onTraining) {
      onTraining();
    } else {
      onTeambuilder();
    }
  };

  return (
    <motion.div
      className="menu-hub"
      variants={reduced ? undefined : STAGE_CONTAINER}
      initial={reduced ? false : 'hidden'}
      animate="show"
    >
      {/* Left Column: Clean Nintendo League Navigation */}
      <div className="menu-nav-col">
        <motion.header variants={reduced ? undefined : headerVariants} className="menu-masthead">
          <div className="menu-brand-row">
            <PokeballMark />
            <div className="menu-brand-text">
              <h1>Pokémon Zenith</h1>
              <p className="menu-tagline">Regulation M-C · Lv. 50 Doubles &amp; Singles</p>
            </div>
          </div>
        </motion.header>

        {onQuickBattle && (
          <motion.button
            type="button"
            id="btn-quick-doubles"
            variants={reduced ? undefined : STAGE_ITEM}
            className="menu-primary-cta"
            onClick={() => {
              playSfx('select');
              onQuickBattle();
            }}
            whileHover={reduced ? undefined : { y: -2 }}
            whileTap={reduced ? undefined : { scale: 0.985, y: 0 }}
            transition={reduced ? INSTANT_TRANSITION : MICRO_SPRING}
          >
            <span className="menu-cta-left">
              <span className="menu-cta-play" aria-hidden="true">
                <Play size={18} fill="currentColor" />
              </span>
              <span className="menu-cta-text">
                <strong>Quick Doubles</strong>
                <small>Jump straight in with {activeTeamName}</small>
              </span>
            </span>
            <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />
          </motion.button>
        )}

        <motion.nav
          variants={reduced ? undefined : STAGE_CONTAINER}
          className="menu-mode-list"
          aria-label="Game modes"
        >
          <MenuRow
            id="tile-cpu"
            title="CPU Battle"
            sub="Practice Singles or Doubles against AI teams"
            icon={<CpuBattleIcon size={22} />}
            reduced={reduced}
            onClick={onCpu}
          />
          <MenuRow
            id="tile-multiplayer"
            title="Online Lobby"
            sub="Host or join a room code to play a friend"
            icon={<MultiplayerIcon size={22} />}
            reduced={reduced}
            onClick={onMultiplayer}
          />
          <MenuRow
            id="tile-teambuilder"
            title="Boxes & Teams"
            sub="Build squads, manage items, and import Showdown pastes"
            meta={`${teamCount} squad${teamCount === 1 ? '' : 's'}`}
            icon={<TeambuilderIcon size={22} />}
            reduced={reduced}
            onClick={onTeambuilder}
          />
          <MenuRow
            id="tile-damage-calc"
            title="Damage & SP Lab"
            sub="Check 16-roll damage calcs, KO ranges, and stat spreads"
            icon={<Calculator size={20} />}
            reduced={reduced}
            onClick={onDamageCalc}
          />
        </motion.nav>
      </div>

      {/* Right Column: Active Squad Studio Showcase */}
      <motion.section
        variants={reduced ? undefined : stageVariants}
        className="menu-squad-stage"
        aria-label={`Active squad ${activeTeamName}`}
      >
        <div className="squad-stage-head">
          <div className="squad-stage-title">
            <span className="squad-stage-eyebrow">Active Squad</span>
            <h2>{activeTeamName}</h2>
          </div>
          <div className="squad-stage-actions">
            {onTraining && (
              <button
                type="button"
                className="btn-secondary menu-stage-btn"
                onClick={() => {
                  playSfx('select');
                  onTraining();
                }}
              >
                <Dumbbell size={14} /> Train SP
              </button>
            )}
            <button
              type="button"
              className="btn-secondary menu-stage-btn"
              onClick={() => {
                playSfx('select');
                onTeambuilder();
              }}
            >
              <Wrench size={14} /> Edit Squad
            </button>
          </div>
        </div>

        <div className="squad-showcase-grid">
          {Array.from({ length: 6 }).map((_, i) => {
            const mon = activeTeam[i];
            if (!mon) {
              return (
                <button
                  key={`empty-${i}`}
                  type="button"
                  className="squad-card empty"
                  onClick={() => {
                    playSfx('select');
                    onTeambuilder();
                  }}
                >
                  <span>Empty Slot</span>
                  <small>Add Pokémon</small>
                </button>
              );
            }
            const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
            const displayName = mon.nickname || spec?.name || mon.speciesId;
            const spriteUrls = getSpriteUrls(mon.speciesId);
            const itemLabel = getItemLabel(mon.item);

            return (
              <motion.button
                key={mon.id}
                type="button"
                className="squad-card"
                title={`${displayName} — Click to train SP`}
                onClick={handleSlotClick}
                whileHover={reduced ? undefined : { y: -3 }}
                whileTap={reduced ? undefined : { scale: 0.98 }}
                transition={reduced ? INSTANT_TRANSITION : MICRO_SPRING}
              >
                <div className="squad-card-sprite-well">
                  <img
                    src={spriteUrls.front}
                    alt={displayName}
                    draggable={false}
                    onError={(e) => {
                      const img = e.currentTarget;
                      const fallback = spec?.spriteUrl || spriteUrls.icon;
                      if (fallback && img.src !== fallback) img.src = fallback;
                    }}
                  />
                </div>
                <div className="squad-card-info">
                  <strong>{displayName}</strong>
                  <div className="squad-card-types">
                    {(spec?.types || []).map((t) => (
                      <span
                        key={t}
                        className="squad-type-pill"
                        style={{ backgroundColor: TYPE_COLORS[t] || '#727c8f' }}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                  <small className="squad-card-item">{itemLabel}</small>
                </div>
              </motion.button>
            );
          })}
        </div>
      </motion.section>
    </motion.div>
  );
};
