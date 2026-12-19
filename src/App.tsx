import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { BattleFormat, CustomPokemon, PlayerTeam } from './types/pokemon';
import { POKEMON_ROSTER } from './data/pokemonRoster';
import { MainMenu } from './components/MainMenu';
import { BroadcastLoader } from './components/BroadcastLoader';
import { LeftRail } from './app/LeftRail';
import { MusicPopover } from './app/MusicPopover';
import { SettingsPanel } from './app/SettingsPanel';
import { useAppStore } from './app/store';
import type { Screen } from './app/store';
import { audioManager } from './audio/audioManager';
import { CinematicIntro } from './intro/CinematicIntro';
import type { TeambuilderTab } from './screens/TeambuilderHub';
import { sanitizePokemonMoves, sanitizeTeam } from './utils/sanitizePokemon';
import { GLIDE_EASE } from './motion/presets';
import './styles/zenith.css';

const Lobby = lazy(() => import('./components/Lobby').then((m) => ({ default: m.Lobby })));
const BattleScreen = lazy(() => import('./components/BattleScreen').then((m) => ({ default: m.BattleScreen })));
const CpuSetup = lazy(() => import('./screens/CpuSetup').then((m) => ({ default: m.CpuSetup })));
const ProfileScreen = lazy(() => import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const TeambuilderHub = lazy(() => import('./screens/TeambuilderHub').then((m) => ({ default: m.TeambuilderHub })));

function createStarterPokemon(speciesId: string): CustomPokemon {
  const spec = POKEMON_ROSTER.find((s) => s.id === speciesId) || POKEMON_ROSTER[0];
  const initialMoves = Array.from(new Set(spec.learnset)).slice(0, 4);
  return sanitizePokemonMoves({
    id: `pkmn_init_${spec.id}_${Math.random().toString(36).substring(2, 7)}`,
    speciesId: spec.id,
    nickname: spec.name,
    level: 50,
    item: spec.megaForm ? (Array.isArray(spec.megaForm) ? spec.megaForm[0].megaStoneId : spec.megaForm.megaStoneId) : 'none',
    ability: spec.abilities[0] || 'Overgrow',
    nature: 'Adamant',
    evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 },
    moves: initialMoves,
  });
}

export function App() {
  const [screen, setScreen] = useState<Screen>('MAIN_MENU');
  const [tbTab, setTbTab] = useState<TeambuilderTab>('Boxes');
  const [format, setFormat] = useState<BattleFormat>('Doubles');
  const settings = useAppStore((s) => s.settings);
  const profile = useAppStore((s) => s.profile);
  const replayIntroNonce = useAppStore((s) => s.replayIntroNonce);
  const [dismissedIntroNonce, setDismissedIntroNonce] = useState<number>(() =>
    settings.introMode === 'skip' ? 0 : -1
  );

  const [teams, setTeams] = useState<PlayerTeam[]>(() => {
    const saved = localStorage.getItem('zenith_teams');
    if (saved) {
      try {
        const parsed: PlayerTeam[] = JSON.parse(saved);
        return parsed.map((t) => ({ ...t, pokemon: sanitizeTeam(t.pokemon || []) }));
      } catch { console.error('Failed to parse saved teams'); }
    }
    return [
      {
        playerId: 'player',
        name: 'Alpha Squad',
        pokemon: ['pawmot', 'absol', 'politoed', 'excadrill', 'volcarona', 'maushold'].map(createStarterPokemon),
      },
    ];
  });
  const [activeTeamIdx, setActiveTeamIdx] = useState(0);
  const [pcBox, setPcBox] = useState<CustomPokemon[]>(() => {
    const teamIds = ['pawmot', 'absol', 'politoed', 'excadrill', 'volcarona', 'maushold'];
    const saved = localStorage.getItem('zenith_pcbox');
    if (saved) {
      try {
        let parsed: CustomPokemon[] = JSON.parse(saved);
        if (parsed.length === POKEMON_ROSTER.length) {
          parsed = parsed.filter((p) => !teamIds.includes(p.speciesId));
        }
        return sanitizeTeam(parsed);
      } catch { console.error('Failed to parse saved PC Box'); }
    }
    return sanitizeTeam(POKEMON_ROSTER.filter((p) => !teamIds.includes(p.id)).map((p) => createStarterPokemon(p.id)));
  });
  const [isHost, setIsHost] = useState(true);
  const [roomId, setRoomId] = useState('LOCAL_SOLO');
  const [battleKey, setBattleKey] = useState(0);

  const activeTeam = teams[activeTeamIdx]?.pokemon || [];

  // Persist state to localStorage
  useEffect(() => {
    localStorage.setItem('zenith_teams', JSON.stringify(teams));
  }, [teams]);

  useEffect(() => {
    localStorage.setItem('zenith_pcbox', JSON.stringify(pcBox));
  }, [pcBox]);

  // Audio volume sync + mute when unfocused
  useEffect(() => {
    audioManager.setVolumes(settings.masterVolume, settings.musicVolume);
  }, [settings.masterVolume, settings.musicVolume]);

  useEffect(() => {
    if (!settings.muteWhenBlurred) return;
    const onVis = () =>
      audioManager.setVolumes(document.hidden ? 0 : settings.masterVolume, settings.musicVolume);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings.muteWhenBlurred, settings.masterVolume, settings.musicVolume]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
  }, [settings.reducedMotion]);

  const handleStartGame = useCallback((hostFlag: boolean, roomCode: string) => {
    setIsHost(hostFlag);
    setRoomId(roomCode);
    setScreen('BATTLE');
  }, []);

  const handleEnterMenu = useCallback(() => {
    localStorage.setItem('zenith_intro_done', '1');
    useAppStore.getState().setIntroDone(true);
    setDismissedIntroNonce(replayIntroNonce);
  }, [replayIntroNonce]);

  const handleQuickDoubles = useCallback(() => {
    localStorage.setItem('zenith_intro_done', '1');
    useAppStore.getState().setIntroDone(true);
    setDismissedIntroNonce(replayIntroNonce);
    setFormat('Doubles');
    handleStartGame(true, 'LOCAL_SOLO');
  }, [replayIntroNonce, handleStartGame]);

  const handleUpdateActiveTeam = (newTeamPkmn: CustomPokemon[]) =>
    setTeams((prev) => prev.map((t, idx) => (idx === activeTeamIdx ? { ...t, pokemon: newTeamPkmn } : t)));

  const handleUpdatePokemonInRoster = (updated: CustomPokemon) => {
    handleUpdateActiveTeam(activeTeam.map((p) => (p.id === updated.id ? updated : p)));
    if (pcBox.some((p) => p.id === updated.id)) setPcBox(pcBox.map((p) => (p.id === updated.id ? updated : p)));
  };

  const openTeambuilder = (tab: TeambuilderTab) => {
    setTbTab(tab);
    setScreen('TEAMBUILDER');
  };

  const reduceMotion = settings.reducedMotion;
  const showIntro = dismissedIntroNonce !== replayIntroNonce;
  const activeIntroMode: 'cinematic' | 'fast' =
    replayIntroNonce > 0
      ? 'cinematic'
      : settings.introMode === 'fast'
        ? 'fast'
        : 'cinematic';

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <div className="zenith-app">
        {screen !== 'BATTLE' && <LeftRail screen={screen} onNavigate={setScreen} />}
        <main className={`zenith-main ${screen === 'BATTLE' ? 'is-battle' : ''}`}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={screen === 'TEAMBUILDER' ? `tb-${tbTab}` : screen}
              className="screen-wrap"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: reduceMotion ? 0.01 : 0.2, ease: GLIDE_EASE },
              }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: { duration: 0.01 } }
                  : { opacity: 0, y: -6, transition: { duration: 0.11, ease: GLIDE_EASE } }
              }
            >
              {screen === 'MAIN_MENU' && (
                <MainMenu
                  teamCount={teams.length}
                  activeTeam={activeTeam}
                  activeTeamName={teams[activeTeamIdx]?.name || 'Alpha Squad'}
                  onMultiplayer={() => setScreen('MULTIPLAYER')}
                  onCpu={() => setScreen('CPU')}
                  onQuickBattle={() => { setFormat('Doubles'); handleStartGame(true, 'LOCAL_SOLO'); }}
                  onTeambuilder={() => openTeambuilder('Boxes')}
                  onTraining={() => openTeambuilder('Training')}
                  onDamageCalc={() => openTeambuilder('Damage Calc')}
                />
              )}
              <Suspense
                fallback={
                  <BroadcastLoader
                    variant="fullscreen"
                    label="SYNCING STADIUM MODULE"
                    sublabel="REGULATION SET M-C"
                  />
                }
              >
                {screen === 'MULTIPLAYER' && (
                  <Lobby
                    format={format}
                    onFormatChange={setFormat}
                    team={activeTeam}
                    teams={teams}
                    activeTeamIdx={activeTeamIdx}
                    onSelectTeamIdx={setActiveTeamIdx}
                    onBackToMenu={() => setScreen('MAIN_MENU')}
                    onTeambuilder={() => openTeambuilder('Boxes')}
                    onStartGame={handleStartGame}
                  />
                )}
                {screen === 'CPU' && (
                  <CpuSetup
                    initialFormat={format}
                    team={activeTeam}
                    teams={teams}
                    activeTeamIdx={activeTeamIdx}
                    onSelectTeamIdx={setActiveTeamIdx}
                    onBack={() => setScreen('MAIN_MENU')}
                    onTeambuilder={() => openTeambuilder('Boxes')}
                    onStart={(f) => { setFormat(f); handleStartGame(true, 'LOCAL_SOLO'); }}
                  />
                )}
                {screen === 'TEAMBUILDER' && (
                  <TeambuilderHub
                    initialTab={tbTab}
                    activeTeam={activeTeam}
                    pcBox={pcBox}
                    teams={teams}
                    onUpdateTeam={handleUpdateActiveTeam}
                    onUpdatePcBox={setPcBox}
                    onUpdateTeams={setTeams}
                    onUpdatePokemon={handleUpdatePokemonInRoster}
                    onBackToMenu={() => setScreen('MAIN_MENU')}
                  />
                )}
                {screen === 'PROFILE' && (
                  <ProfileScreen
                    activeTeam={activeTeam}
                    activeTeamName={teams[activeTeamIdx]?.name || 'Alpha Squad'}
                  />
                )}
                {screen === 'BATTLE' && (
                  <BattleScreen
                    key={battleKey}
                    format={format}
                    playerTeam={activeTeam}
                    isHost={isHost}
                    roomId={roomId}
                    onRematch={() => setBattleKey((k) => k + 1)}
                    onExit={() => setScreen('MAIN_MENU')}
                  />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <MusicPopover />
        <SettingsPanel />

        <AnimatePresence>
          {showIntro && (
            <CinematicIntro
              key={`cinematic-intro-${replayIntroNonce}`}
              mode={activeIntroMode}
              reducedMotion={reduceMotion}
              activeTeam={activeTeam}
              activeTeamName={teams[activeTeamIdx]?.name || 'Alpha Squad'}
              trainerName={profile.name}
              trainerAvatar={profile.avatar}
              wins={profile.wins}
              losses={profile.losses}
              onEnterMenu={handleEnterMenu}
              onQuickDoubles={handleQuickDoubles}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

export default App;
