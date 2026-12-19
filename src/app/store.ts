import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type IntroMode = 'cinematic' | 'fast' | 'skip';

export interface Settings {
  masterVolume: number; // 0-100
  musicVolume: number;
  sfxVolume: number;
  muteWhenBlurred: boolean;
  animationSpeed: 'Slow' | 'Normal' | 'Fast';
  particleQuality: 'Low' | 'Medium' | 'High';
  reducedMotion: boolean;
  screenShake: boolean;
  textSpeed: 'Slow' | 'Normal' | 'Fast';
  autoSkipAnimations: boolean;
  cpuTimer: boolean;
  showDamagePercent: boolean;
  arenaTheme: 'Random' | 'Sunlit Meadow' | 'Terracotta Court' | 'Shrine Courtyard' | 'League Stadium' | 'Coastal Terrace';
  introMode: IntroMode;
}

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 80,
  musicVolume: 70,
  sfxVolume: 80,
  muteWhenBlurred: true,
  animationSpeed: 'Normal',
  particleQuality: 'High',
  reducedMotion: false,
  screenShake: true,
  textSpeed: 'Normal',
  autoSkipAnimations: false,
  cpuTimer: true,
  showDamagePercent: true,
  arenaTheme: 'Random',
  introMode: 'cinematic',
};

export const SETTING_PRESETS: Record<string, Settings> = {
  Default: DEFAULT_SETTINGS,
  Performance: {
    ...DEFAULT_SETTINGS,
    particleQuality: 'Low',
    screenShake: false,
    animationSpeed: 'Fast',
    autoSkipAnimations: true,
    introMode: 'fast',
  },
  Cinematic: {
    ...DEFAULT_SETTINGS,
    animationSpeed: 'Slow',
    particleQuality: 'High',
    textSpeed: 'Slow',
    introMode: 'cinematic',
  },
};

export interface MatchRecord {
  id: string;
  result: 'Win' | 'Loss';
  mode: 'CPU' | 'Multiplayer';
  format: 'Singles' | 'Doubles';
  turns: number;
  date: number;
}

interface ProfileState {
  name: string;
  avatar: string;
  wins: number;
  losses: number;
  history: MatchRecord[];
  usage: Record<string, number>;
}

export type Screen =
  | 'MAIN_MENU'
  | 'MULTIPLAYER'
  | 'CPU'
  | 'TEAMBUILDER'
  | 'PROFILE'
  | 'BATTLE';

export type CpuArchetype = 'balanced' | 'rain' | 'trick_room' | 'mega_offense';
export type CpuDifficulty = 'casual' | 'smart' | 'master' | 'champion';

const VALID_CPU_DIFFICULTIES: readonly CpuDifficulty[] = ['casual', 'smart', 'master', 'champion'];

interface AppStore {
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  loadPreset: (name: string) => void;

  profile: ProfileState;
  setProfileName: (name: string) => void;
  setAvatar: (a: string) => void;
  recordMatch: (rec: Omit<MatchRecord, 'id' | 'date'>, usedSpecies: string[]) => void;

  cpuArchetype: CpuArchetype;
  cpuDifficulty: CpuDifficulty;
  setCpuArchetype: (a: CpuArchetype) => void;
  setCpuDifficulty: (d: CpuDifficulty) => void;

  // transient UI state (not persisted)
  introDone: boolean;
  setIntroDone: (v: boolean) => void;
  replayIntroNonce: number;
  triggerReplayIntro: () => void;
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  musicOpen: boolean;
  setMusicOpen: (v: boolean) => void;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      settings: DEFAULT_SETTINGS,
      setSetting: (key, value) =>
        set((s) => ({ settings: { ...s.settings, [key]: value } })),
      loadPreset: (name) =>
        set({ settings: { ...(SETTING_PRESETS[name] ?? DEFAULT_SETTINGS) } }),

      profile: { name: 'Trainer', avatar: '⚡', wins: 0, losses: 0, history: [], usage: {} },
      setProfileName: (name) => set((s) => ({ profile: { ...s.profile, name } })),
      setAvatar: (avatar) => set((s) => ({ profile: { ...s.profile, avatar } })),
      recordMatch: (rec, usedSpecies) =>
        set((s) => {
          const usage = { ...s.profile.usage };
          usedSpecies.forEach((id) => (usage[id] = (usage[id] || 0) + 1));
          return {
            profile: {
              ...s.profile,
              wins: s.profile.wins + (rec.result === 'Win' ? 1 : 0),
              losses: s.profile.losses + (rec.result === 'Loss' ? 1 : 0),
              usage,
              history: [
                { ...rec, id: Math.random().toString(36).slice(2), date: Date.now() },
                ...s.profile.history,
              ].slice(0, 30),
            },
          };
        }),

      cpuArchetype: 'balanced',
      cpuDifficulty: 'smart',
      setCpuArchetype: (cpuArchetype) => set({ cpuArchetype }),
      setCpuDifficulty: (cpuDifficulty) => set({ cpuDifficulty }),

      introDone: false,
      setIntroDone: (introDone) => set({ introDone }),
      replayIntroNonce: 0,
      triggerReplayIntro: () =>
        set((s) => ({
          replayIntroNonce: s.replayIntroNonce + 1,
          settingsOpen: false,
          musicOpen: false,
        })),
      settingsOpen: false,
      setSettingsOpen: (settingsOpen) => set({ settingsOpen, musicOpen: false }),
      musicOpen: false,
      setMusicOpen: (musicOpen) => set({ musicOpen }),
    }),
    {
      name: 'zenith-save',
      partialize: (s) => ({
        settings: s.settings,
        profile: s.profile,
        cpuArchetype: s.cpuArchetype,
        cpuDifficulty: s.cpuDifficulty,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<AppStore>;
        const cpuDifficulty =
          persisted.cpuDifficulty && VALID_CPU_DIFFICULTIES.includes(persisted.cpuDifficulty)
            ? persisted.cpuDifficulty
            : currentState.cpuDifficulty;
        return {
          ...currentState,
          ...persisted,
          cpuDifficulty,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(persisted.settings ?? {}),
          },
        };
      },
    }
  )
);

export const animSpeedFactor = (s: Settings) =>
  s.reducedMotion ? 0.01 : s.animationSpeed === 'Slow' ? 1.6 : s.animationSpeed === 'Fast' ? 0.6 : 1;
