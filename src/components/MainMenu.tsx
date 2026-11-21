import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Shield, Calculator, Sparkles, Wrench, Play, ChevronRight, Dumbbell } from 'lucide-react';
import type { CustomPokemon } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from '../battle/types';
import { MultiplayerIcon, CpuBattleIcon, TeambuilderIcon } from '../app/icons';
import { useAppStore } from '../app/store';
import { playSfx } from '../audio/sfx';
import {
  GLIDE_EASE,
  GLIDE_TRANSITION,
  INSTANT_TRANSITION,
  SNAP_SPRING,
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
  hidden: { opacity: 0, y: -12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.34, ease: GLIDE_EASE },
  },
};

const dockVariants = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { ...GLIDE_TRANSITION, delay: 0.12 },
  },
};

interface TileProps {
  id: string;
  cls: string;
  title: string;
  sub: string;
  tag: string;
  mascot: string;
  icon: React.ReactNode;
  reduced: boolean;
  onClick: () => void;
}

const MenuTile: React.FC<TileProps> = ({ id, cls, title, sub, tag, mascot, icon, reduced, onClick }) => {
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const handleActivate = () => {
    playSfx('select');
    onClick();
  };

  return (
    <motion.div
      variants={reduced ? undefined : STAGE_ITEM}
      id={id}
      role="button"
      tabIndex={0}
      className={`menu-tile ${cls}`}
      onClick={handleActivate}
      onPointerMove={handlePointerMove}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActivate();
        }
      }}
      whileHover={reduced ? undefined : { y: -6, scale: 1.008 }}
      whileTap={reduced ? undefined : { scale: 0.985, y: -2 }}
      transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
    >
      <div className="tile-spotlight" aria-hidden="true" />
      <div className="tile-glow" aria-hidden="true" />
      <div className="tile-top">
        <div className="tile-icon">{icon}</div>
        <span className="tile-tag">{tag}</span>
      </div>
      <img
        className="tile-mascot"
        src={`https://play.pokemonshowdown.com/sprites/ani/${mascot}.gif`}
        alt=""
        draggable={false}
      />
      <div className="tile-text">
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
      <span className="tile-go" aria-hidden="true">
        <ChevronRight size={20} strokeWidth={2.5} />
      </span>
    </motion.div>
  );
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

  const aceSpecies = activeTeam[0]
    ? POKEMON_ROSTER.find((s) => s.id === activeTeam[0].speciesId)
    : undefined;
  const aceGlowColor = TYPE_COLORS[aceSpecies?.types[0] || ''] || '#38bdf8';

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
      className="menu-screen"
      style={{ ['--ace-glow' as string]: aceGlowColor }}
      variants={reduced ? undefined : STAGE_CONTAINER}
      initial={reduced ? false : 'hidden'}
      animate="show"
    >
      <div className="menu-ambient-glow" aria-hidden="true" />

      <motion.header variants={reduced ? undefined : headerVariants} className="menu-header-modern">
        <div className="menu-season-pill">
          <Shield size={13} />
          <span>CHAMPIONS STADIUM · REGULATION SET M-C</span>
        </div>
        <h1>POKÉMON ZENITH</h1>
        <p className="menu-tagline">Competitive VGC &amp; Singles Battle Client · Level 50 Standardized</p>
      </motion.header>

      <motion.div variants={reduced ? undefined : STAGE_CONTAINER} className="menu-bento-grid">
        <MenuTile
          id="tile-cpu"
          cls="t-cpu"
          tag="Solo Arena"
          mascot="garchomp"
          title="CPU Battle"
          sub="Singles or Doubles VGC practice against AI squads"
          icon={<CpuBattleIcon size={28} />}
          reduced={reduced}
          onClick={onCpu}
        />
        <MenuTile
          id="tile-multiplayer"
          cls="t-mp"
          tag="Peer-to-Peer"
          mascot="lucario"
          title="Online Lobby"
          sub="Host or join a live room code to battle a friend"
          icon={<MultiplayerIcon size={28} />}
          reduced={reduced}
          onClick={onMultiplayer}
        />
        <MenuTile
          id="tile-teambuilder"
          cls="t-tb"
          tag={`${teamCount} Squad${teamCount === 1 ? '' : 's'}`}
          mascot="gardevoir"
          title="Squad & Boxes"
          sub="Build Regulation M-C teams, import Showdown pastes & equip items"
          icon={<TeambuilderIcon size={28} />}
          reduced={reduced}
          onClick={onTeambuilder}
        />
        <MenuTile
          id="tile-damage-calc"
          cls="t-calc"
          tag="66 SP / Lv.50"
          mascot="metagross"
          title="Damage & SP Lab"
          sub="Live 16-roll damage calculator, KO verdicts & stat training"
          icon={<Calculator size={26} />}
          reduced={reduced}
          onClick={onDamageCalc}
        />
      </motion.div>

      {/* Active Squad Dock */}
      <motion.footer variants={reduced ? undefined : dockVariants} className="menu-squad-dock">
        <div className="squad-dock-left">
          <div className="squad-dock-meta">
            <span className="squad-dock-label">ACTIVE SQUAD</span>
            <strong>{activeTeamName}</strong>
          </div>
          <div className="squad-dock-mons">
            {Array.from({ length: 6 }).map((_, i) => {
              const mon = activeTeam[i];
              if (!mon) {
                return <div key={`empty-${i}`} className="squad-dock-slot empty" aria-hidden="true" />;
              }
              const spec = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
              const tColor = TYPE_COLORS[spec?.types[0] || 'Normal'] || '#6366f1';
              const displayName = mon.nickname || spec?.name || mon.speciesId;
              return (
                <motion.button
                  key={mon.id}
                  type="button"
                  className="squad-dock-slot interactive"
                  title={`${displayName} (${mon.ability}) — Click to Train SP`}
                  aria-label={`Train ${displayName}`}
                  style={{ ['--tc' as string]: tColor }}
                  onClick={handleSlotClick}
                  whileHover={reduced ? undefined : { y: -5, scale: 1.1 }}
                  whileTap={reduced ? undefined : { scale: 0.94 }}
                  transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                >
                  <img
                    src={getSpriteUrls(mon.speciesId).icon}
                    alt={displayName}
                    draggable={false}
                    onError={(e) => {
                      if (spec?.spriteUrl) (e.currentTarget as HTMLImageElement).src = spec.spriteUrl;
                    }}
                  />
                  <span className="squad-slot-tip" aria-hidden="true">
                    <strong>{displayName}</strong>
                    <small>{mon.ability} · Train SP →</small>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="squad-dock-actions">
          {onTraining && (
            <motion.button
              type="button"
              className="squad-dock-btn ghost"
              onClick={() => {
                playSfx('select');
                onTraining();
              }}
              whileHover={reduced ? undefined : { y: -2 }}
              whileTap={reduced ? undefined : { scale: 0.96, y: 0 }}
              transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
            >
              <Dumbbell size={14} /> Train SP
            </motion.button>
          )}
          <motion.button
            type="button"
            className="squad-dock-btn ghost"
            onClick={() => {
              playSfx('select');
              onTeambuilder();
            }}
            whileHover={reduced ? undefined : { y: -2 }}
            whileTap={reduced ? undefined : { scale: 0.96, y: 0 }}
            transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <Wrench size={14} /> Edit Squad
          </motion.button>
          {onQuickBattle && (
            <motion.button
              type="button"
              className="squad-dock-btn primary"
              onClick={() => {
                playSfx('select');
                onQuickBattle();
              }}
              whileHover={reduced ? undefined : { y: -2, scale: 1.02 }}
              whileTap={reduced ? undefined : { scale: 0.96, y: 0 }}
              transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
            >
              <Play size={14} fill="currentColor" />
              <span>Quick Doubles</span>
              <Sparkles size={13} />
            </motion.button>
          )}
        </div>
      </motion.footer>
    </motion.div>
  );
};
