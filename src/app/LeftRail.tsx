import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useAppStore } from './store';
import type { Screen } from './store';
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

  const renderBtn = (item: RailItem, active: boolean, onClick: () => void) => (
    <button
      key={item.id}
      type="button"
      id={`rail-${item.id}`}
      className={`rail-btn ${active ? 'active' : ''}`}
      onClick={onClick}
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
    >
      {active && (
        <motion.span
          layoutId="rail-pill"
          className="rail-pill"
          transition={
            reduced
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 440, damping: 32, mass: 0.85 }
          }
        />
      )}
      <motion.span
        className="rail-icon-wrap"
        whileHover={reduced ? undefined : { scale: 1.08 }}
        whileTap={reduced ? undefined : { scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 480, damping: 26 }}
      >
        <item.icon size={22} className="rail-icon" />
      </motion.span>
      <span className="rail-tip" aria-hidden>{item.label}</span>
    </button>
  );

  return (
    <aside className="left-rail">
      <nav className="rail-group">
        {TOP.map((item) =>
          item.id === 'music'
            ? renderBtn(item, musicOpen, () => { setSettingsOpen(false); setMusicOpen(!musicOpen); })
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
          screen === 'PROFILE' && !settingsOpen,
          () => { setMusicOpen(false); setSettingsOpen(false); onNavigate('PROFILE'); }
        )}
        {renderBtn(
          { id: 'settings', label: 'Settings', icon: SettingsIcon },
          settingsOpen,
          () => setSettingsOpen(!settingsOpen)
        )}
      </div>
    </aside>
  );
};
