import React, { useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon } from '../types/pokemon';
import { useAppStore } from '../app/store';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from '../battle/types';
import { playSfx } from '../audio/sfx';
import {
  GLIDE_EASE,
  INSTANT_TRANSITION,
  MICRO_SPRING,
  SNAP_SPRING,
  STAGE_CONTAINER,
  STAGE_ITEM,
} from '../motion/presets';
import { AnimatedNumber } from '../motion/useAnimatedNumber';

const AVATARS = ['⚡', '🔥', '💧', '🌿', '👑', '🌙', '❄️', '🐉'];

const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface ProfileScreenProps {
  activeTeam?: CustomPokemon[];
  activeTeamName?: string;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  activeTeam = [],
  activeTeamName = 'Active Squad',
}) => {
  const { profile, setProfileName, setAvatar } = useAppStore();
  const [isEditing, setIsEditing] = useState(false);
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const osReduced = useReducedMotion();
  const reduced = Boolean(osReduced || storeReduced);
  const ringGradId = `winrate-${useId().replace(/:/g, '')}`;

  const total = profile.wins + profile.losses;
  const rate = total ? Math.round((profile.wins / total) * 100) : 0;
  const targetOffset = RING_CIRCUMFERENCE * (1 - rate / 100);
  const top = Object.entries(profile.usage).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxUsage = top[0]?.[1] ?? 1;

  return (
    <div className="profile-screen">
      <motion.section
        className="profile-card"
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? INSTANT_TRANSITION : { duration: 0.28, ease: GLIDE_EASE }}
      >
        <div className="profile-card-main">
          <div className="profile-avatar">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={profile.avatar}
                initial={reduced ? false : { scale: 0.72, opacity: 0, rotate: -10 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={reduced ? undefined : { scale: 0.72, opacity: 0, rotate: 10 }}
                transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
              >
                {profile.avatar}
              </motion.span>
            </AnimatePresence>
          </div>

          <div className="profile-id">
            <div className="profile-passport-badge">
              <span>Trainer Card · Regulation M-C</span>
            </div>
            <div className="profile-name-row">
              {isEditing ? (
                <input
                  value={profile.name}
                  maxLength={16}
                  autoFocus
                  onChange={(e) => setProfileName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') setIsEditing(false);
                  }}
                  aria-label="Trainer name"
                />
              ) : (
                <h2 className="profile-name-display">{profile.name || 'Trainer'}</h2>
              )}
              <button
                type="button"
                className="profile-edit-btn"
                onClick={() => setIsEditing((prev) => !prev)}
                aria-expanded={isEditing}
              >
                {isEditing ? 'Done' : 'Edit'}
              </button>
            </div>
          </div>

          <div className="profile-stats">
            <div className="profile-stat-nums">
              <div className="profile-stat-cell">
                <b className="stat-wins"><AnimatedNumber value={profile.wins} /></b>
                <small>Wins</small>
              </div>
              <div className="profile-stat-cell">
                <b className="stat-losses"><AnimatedNumber value={profile.losses} /></b>
                <small>Losses</small>
              </div>
              <div className="profile-stat-cell">
                <b><AnimatedNumber value={total} /></b>
                <small>Matches</small>
              </div>
            </div>

            <div
              className="winrate-ring"
              role="img"
              aria-label={`Win rate ${rate} percent`}
            >
              <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
                <defs>
                  <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#1d6fd6" />
                    <stop offset="100%" stopColor="#138a5b" />
                  </linearGradient>
                </defs>
                <circle
                  className="winrate-ring-track"
                  cx="48"
                  cy="48"
                  r={RING_RADIUS}
                  fill="none"
                  strokeWidth="7"
                />
                <motion.circle
                  className="winrate-ring-fill"
                  cx="48"
                  cy="48"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={`url(#${ringGradId})`}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  transform="rotate(-90 48 48)"
                  initial={
                    reduced
                      ? { strokeDashoffset: targetOffset }
                      : { strokeDashoffset: RING_CIRCUMFERENCE }
                  }
                  animate={{ strokeDashoffset: targetOffset }}
                  transition={
                    reduced
                      ? INSTANT_TRANSITION
                      : { type: 'spring', stiffness: 130, damping: 24, mass: 0.85 }
                  }
                />
              </svg>
              <div className="winrate-ring-label">
                <strong><AnimatedNumber value={rate} suffix="%" /></strong>
                <small>Win Rate</small>
              </div>
            </div>
          </div>
        </div>

        {/* Collapsible Avatar Emblem Picker */}
        <AnimatePresence initial={false}>
          {isEditing && (
            <motion.div
              key="profile-edit-tray"
              className="profile-edit-tray"
              initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={reduced ? INSTANT_TRANSITION : { duration: 0.2, ease: GLIDE_EASE }}
            >
              <div className="profile-edit-tray-inner">
                <span className="profile-edit-label">Emblem</span>
                <div className="avatar-pick" role="radiogroup" aria-label="Trainer avatar">
                  {AVATARS.map((a) => {
                    const isSelected = a === profile.avatar;
                    return (
                      <motion.button
                        key={a}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={isSelected ? 'active' : ''}
                        onClick={() => {
                          playSfx('select');
                          setAvatar(a);
                        }}
                        whileHover={reduced ? undefined : { y: -2, scale: 1.08 }}
                        whileTap={reduced ? undefined : { scale: 0.9 }}
                        transition={reduced ? INSTANT_TRANSITION : MICRO_SPRING}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId="avatar-active-pill"
                            className="avatar-pick-pill"
                            transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                          />
                        )}
                        <span className="avatar-pick-emoji">{a}</span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Active Squad Showcase */}
        {activeTeam.length > 0 && (
          <div className="profile-squad-strip">
            <div className="profile-squad-head">
              <span className="profile-squad-label">{activeTeamName}</span>
              <span className="profile-squad-count tnum">{activeTeam.length}/6</span>
            </div>
            <div className="profile-squad-grid">
              {activeTeam.slice(0, 6).map((mon) => {
                const sp = POKEMON_ROSTER.find((s) => s.id === mon.speciesId);
                return (
                  <div key={mon.id} className="profile-squad-tile">
                    <img
                      src={getSpriteUrls(mon.speciesId).front}
                      onError={(e) => {
                        if (sp?.spriteUrl && e.currentTarget.src !== sp.spriteUrl) {
                          e.currentTarget.src = sp.spriteUrl;
                        }
                      }}
                      alt={mon.nickname || sp?.name || mon.speciesId}
                      draggable={false}
                    />
                    <span>{mon.nickname || sp?.name}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.section>

      <div className="profile-cols">
        <motion.section
          className="profile-panel"
          initial={reduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? INSTANT_TRANSITION : { duration: 0.34, delay: 0.06, ease: GLIDE_EASE }}
        >
          <div className="profile-panel-head">
            <h3>Most Deployed Pokémon</h3>
            {top.length > 0 && <span className="profile-panel-meta tnum">Top {top.length}</span>}
          </div>
          {top.length === 0 && <p className="muted">Complete a match to track Pokémon usage.</p>}
          {top.length > 0 && (
            <motion.div
              className="profile-row-list"
              variants={reduced ? undefined : STAGE_CONTAINER}
              initial={reduced ? false : 'hidden'}
              animate="show"
            >
              {top.map(([id, n], idx) => {
                const sp = POKEMON_ROSTER.find((s) => s.id === id);
                const typeColor = TYPE_COLORS[sp?.types[0] || 'Normal'] || '#38bdf8';
                const usageRatio = Math.max(0.08, n / maxUsage);
                return (
                  <motion.div
                    key={id}
                    className="usage-row"
                    variants={reduced ? undefined : STAGE_ITEM}
                    whileHover={reduced ? undefined : { x: 4 }}
                    transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                  >
                    <span className="usage-rank tnum">#{idx + 1}</span>
                    <img
                      src={getSpriteUrls(id).front}
                      onError={(e) => {
                        if (sp?.spriteUrl && e.currentTarget.src !== sp.spriteUrl) {
                          e.currentTarget.src = sp.spriteUrl;
                        }
                      }}
                      alt=""
                      draggable={false}
                    />
                    <div className="usage-info">
                      <div className="usage-top">
                        <span className="usage-name">{sp?.name ?? id}</span>
                        <b className="tnum">{n} {n === 1 ? 'match' : 'matches'}</b>
                      </div>
                      <div className="usage-bar-track" aria-hidden="true">
                        <motion.div
                          className="usage-bar-fill"
                          style={{
                            ['--tc' as string]: typeColor,
                            transformOrigin: '0% 50%',
                          }}
                          initial={reduced ? false : { scaleX: 0 }}
                          animate={{ scaleX: usageRatio }}
                          transition={
                            reduced
                              ? INSTANT_TRANSITION
                              : { duration: 0.45, delay: 0.1 + idx * 0.045, ease: GLIDE_EASE }
                          }
                        />
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </motion.section>

        <motion.section
          className="profile-panel"
          initial={reduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? INSTANT_TRANSITION : { duration: 0.34, delay: 0.12, ease: GLIDE_EASE }}
        >
          <div className="profile-panel-head">
            <h3>Recent Battle Log</h3>
            {profile.history.length > 0 && (
              <span className="profile-panel-meta tnum">
                Last {Math.min(profile.history.length, 8)}
              </span>
            )}
          </div>
          {profile.history.length === 0 && <p className="muted">No matches recorded yet.</p>}
          {profile.history.length > 0 && (
            <motion.div
              className="profile-row-list"
              variants={reduced ? undefined : STAGE_CONTAINER}
              initial={reduced ? false : 'hidden'}
              animate="show"
            >
              {profile.history.slice(0, 8).map((m) => (
                <motion.div
                  key={m.id}
                  className={`hist-row ${m.result}`}
                  variants={reduced ? undefined : STAGE_ITEM}
                  whileHover={reduced ? undefined : { x: 4 }}
                  transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                >
                  <span className="hist-badge">{m.result}</span>
                  <span className="hist-meta">{m.mode} · {m.format}</span>
                  <small className="tnum">{m.turns} {m.turns === 1 ? 'turn' : 'turns'}</small>
                </motion.div>
              ))}
            </motion.div>
          )}
        </motion.section>
      </div>
    </div>
  );
};
