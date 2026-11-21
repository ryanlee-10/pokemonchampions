import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useAppStore } from './store';
import type { Screen } from './store';
import { useAudio } from '../audio/audioManager';
import { playSfx } from '../audio/sfx';
import { INSTANT_TRANSITION, SNAP_SPRING } from '../motion/presets';
import {
  HomeIcon, MusicIcon, MultiplayerIcon, CpuBattleIcon,
  TeambuilderIcon, ProfileIcon, SettingsIcon,
} from './icons';

interface RailItem {
  id: string;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
  screen?: Screen;
}

const TOP: RailItem[] = [
  { id: 'home', label: 'Home', icon: HomeIcon, screen: 'MAIN_MENU' },
  { id: 'music', label: 'Music', icon: MusicIcon },
  { id: 'mp', label: 'Multiplayer Battle', icon: MultiplayerIcon, screen: 'MULTIPLAYER' },
  { id: 'cpu', label: 'CPU Battle', icon: CpuBattleIcon, screen: 'CPU' },
  { id: 'tb', label: 'Teambuilder', icon: TeambuilderIcon, screen: 'TEAMBUILDER' },
];

interface Props {
  screen: Screen;
  onNavigate: (s: Screen) => void;
}

export const LeftRail: React.FC<Props> = ({ screen, onNavigate }) => {
  const musicOpen = useAppStore((s) => s.musicOpen);
  const setMusicOpen = useAppStore((s) => s.setMusicOpen);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const osReduced = useReducedMotion();
  const reduced = Boolean(osReduced || storeReduced);
  const audio = useAudio();

  const renderBtn = (item: RailItem, active: boolean, onClick: () => void, showEq = false) => (
    <button
      key={item.id}
      type="button"
      id={`rail-${item.id}`}
      className={`rail-btn ${active ? 'active' : ''} ${showEq ? 'is-playing' : ''}`}
      onClick={() => {
        playSfx('select');
        onClick();
      }}
      aria-label={showEq ? `${item.label} (Playing)` : item.label}
      aria-current={active ? 'page' : undefined}
    >
      {active && (
        <motion.span
          layoutId="rail-pill"
          className="rail-pill"
          transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
        />
      )}
      <motion.span
        className="rail-icon-wrap"
        whileHover={reduced ? undefined : { scale: 1.08 }}
        whileTap={reduced ? undefined : { scale: 0.92 }}
        transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
      >
        <item.icon size={22} className="rail-icon" />
      </motion.span>
      {showEq && (
        <span className="rail-eq" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      <span className="rail-tip" aria-hidden="true">{item.label}</span>
    </button>
  );

  return (
    <aside className="left-rail">
      <nav className="rail-group" aria-label="Primary navigation">
        {TOP.map((item) =>
          item.id === 'music'
            ? renderBtn(
                item,
                musicOpen,
                () => {
                  setSettingsOpen(false);
                  setMusicOpen(!musicOpen);
                },
                audio.playing
              )
            : renderBtn(item, item.screen === screen && !musicOpen && !settingsOpen, () => {
                setMusicOpen(false);
                setSettingsOpen(false);
                onNavigate(item.screen!);
              })
        )}
      </nav>
      <div className="rail-group rail-bottom">
        {renderBtn(
          { id: 'profile', label: 'Profile', icon: ProfileIcon, screen: 'PROFILE' },
          screen === 'PROFILE' && !musicOpen && !settingsOpen,
          () => {
            setMusicOpen(false);
            setSettingsOpen(false);
            onNavigate('PROFILE');
          }
        )}
        {renderBtn(
          { id: 'settings', label: 'Settings', icon: SettingsIcon },
          settingsOpen,
          () => {
            setMusicOpen(false);
            setSettingsOpen(!settingsOpen);
          }
        )}
      </div>
    </aside>
  );
};
