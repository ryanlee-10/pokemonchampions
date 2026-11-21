import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAppStore } from '../app/store';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { getSpriteUrls } from '../battle/types';

const AVATARS = ['⚡', '🔥', '💧', '🌿', '👑', '🌙', '❄️', '🐉'];
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

const listVariants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.045, delayChildren: 0.1 },
  },
};

const rowVariants = {
  hidden: { opacity: 0, x: -10 },
  show: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.3, ease: EASE_OUT_EXPO },
  },
};

export const ProfileScreen: React.FC = () => {
  const { profile, setProfileName, setAvatar } = useAppStore();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const osReduced = useReducedMotion();
  const reduced = Boolean(osReduced || storeReduced);

  const total = profile.wins + profile.losses;
  const rate = total ? Math.round((profile.wins / total) * 100) : 0;
  const top = Object.entries(profile.usage).sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <div className="profile-screen">
      <motion.section
        className="profile-card"
        initial={reduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0.01 } : { duration: 0.38, ease: EASE_OUT_EXPO }}
      >
        <div className="profile-avatar">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={profile.avatar}
              initial={reduced ? false : { scale: 0.65, opacity: 0, rotate: -12 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={reduced ? undefined : { scale: 0.7, opacity: 0, rotate: 12 }}
              transition={
                reduced
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 460, damping: 24 }
              }
            >
              {profile.avatar}
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="profile-id">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#38bdf8' }}>
              CHAMPS TRAINER PASSPORT · REG M-C
            </span>
          </div>
          <input value={profile.name} maxLength={16} onChange={(e) => setProfileName(e.target.value)} aria-label="Trainer name" />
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
                  onClick={() => setAvatar(a)}
                  whileHover={reduced ? undefined : { y: -3, scale: 1.12 }}
                  whileTap={reduced ? undefined : { scale: 0.88 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="avatar-active-pill"
                      className="avatar-pick-pill"
                      transition={
                        reduced
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 460, damping: 30 }
                      }
                    />
                  )}
                  <span className="avatar-pick-emoji">{a}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
        <div className="profile-stats">
          <div><b>{profile.wins}</b><small>Wins</small></div>
          <div><b>{profile.losses}</b><small>Losses</small></div>
          <div><b>{rate}%</b><small>Win Rate</small></div>
        </div>
      </motion.section>

      <div className="profile-cols">
        <motion.section
          className="profile-panel"
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0.01 } : { duration: 0.38, delay: 0.06, ease: EASE_OUT_EXPO }}
        >
          <h3>Most Deployed Pokémon</h3>
          {top.length === 0 && <p className="muted">Complete a match to track Pokémon usage.</p>}
          {top.length > 0 && (
            <motion.div
              className="profile-row-list"
              variants={reduced ? undefined : listVariants}
              initial={reduced ? false : 'hidden'}
              animate="show"
            >
              {top.map(([id, n], idx) => {
                const sp = POKEMON_ROSTER.find((s) => s.id === id);
                return (
                  <motion.div
                    key={id}
                    className="usage-row"
                    variants={reduced ? undefined : rowVariants}
                  >
                    <span className="usage-rank">#{idx + 1}</span>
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
                    <span className="usage-name">{sp?.name ?? id}</span>
                    <b>{n} {n === 1 ? 'match' : 'matches'}</b>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </motion.section>
        <motion.section
          className="profile-panel"
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0.01 } : { duration: 0.38, delay: 0.12, ease: EASE_OUT_EXPO }}
        >
          <h3>Recent Battle Log</h3>
          {profile.history.length === 0 && <p className="muted">No matches recorded yet.</p>}
          {profile.history.length > 0 && (
            <motion.div
              className="profile-row-list"
              variants={reduced ? undefined : listVariants}
              initial={reduced ? false : 'hidden'}
              animate="show"
            >
              {profile.history.slice(0, 8).map((m) => (
                <motion.div
                  key={m.id}
                  className={`hist-row ${m.result}`}
                  variants={reduced ? undefined : rowVariants}
                >
                  <b>{m.result}</b>
                  <span>{m.mode} · {m.format}</span>
                  <small>{m.turns} {m.turns === 1 ? 'turn' : 'turns'}</small>
                </motion.div>
              ))}
            </motion.div>
          )}
        </motion.section>
      </div>
    </div>
  );
};
