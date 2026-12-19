import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon, PlayerTeam } from '../types/pokemon';
import { BoxesScreen } from '../components/BoxesScreen';
import { TrainingScreen } from '../components/TrainingScreen';
import { BattleCalculator } from '../components/BattleCalculator';
import { useAppStore } from '../app/store';
import { GLIDE_EASE, INSTANT_TRANSITION, SNAP_SPRING } from '../motion/presets';

export type TeambuilderTab = 'Boxes' | 'Training' | 'Damage Calc';
const TABS: TeambuilderTab[] = ['Boxes', 'Training', 'Damage Calc'];

interface Props {
  initialTab: TeambuilderTab;
  activeTeam: CustomPokemon[];
  pcBox: CustomPokemon[];
  teams: PlayerTeam[];
  onUpdateTeam: (t: CustomPokemon[]) => void;
  onUpdatePcBox: (b: CustomPokemon[]) => void;
  onUpdateTeams: React.Dispatch<React.SetStateAction<PlayerTeam[]>>;
  onUpdatePokemon: (p: CustomPokemon) => void;
  onBackToMenu: () => void;
}

const tabSlideVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 18 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * -12 }),
};

export const TeambuilderHub: React.FC<Props> = (p) => {
  const [tab, setTab] = useState<TeambuilderTab>(p.initialTab);
  const prevIdxRef = useRef<number>(TABS.indexOf(p.initialTab));
  const [direction, setDirection] = useState<number>(1);
  const [selectedPokemonId, setSelectedPokemonId] = useState<string | undefined>(undefined);
  const osReduced = useReducedMotion();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const reduced = Boolean(osReduced || storeReduced);

  const selectTab = (nextTab: TeambuilderTab) => {
    const nextIdx = TABS.indexOf(nextTab);
    const prevIdx = prevIdxRef.current;
    if (nextIdx !== prevIdx) {
      setDirection(nextIdx > prevIdx ? 1 : -1);
      prevIdxRef.current = nextIdx;
    }
    setTab(nextTab);
  };

  const handleTrainPokemon = (pkmnId: string) => {
    setSelectedPokemonId(pkmnId);
    selectTab('Training');
  };

  return (
    <div className="tb-hub">
      <div className="tb-tabs" role="tablist" aria-label="Teambuilder sections">
        {TABS.map((t) => {
          const isActive = t === tab;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={isActive}
              id={`tb-tab-${t.replace(' ', '-').toLowerCase()}`}
              className={isActive ? 'active' : ''}
              onClick={() => selectTab(t)}
            >
              {isActive && (
                <motion.span
                  layoutId="tb-tab-pill"
                  className="tb-pill"
                  transition={reduced ? INSTANT_TRANSITION : SNAP_SPRING}
                />
              )}
              <span>{t}</span>
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait" initial={false} custom={direction}>
        <motion.div
          key={tab}
          custom={direction}
          className="tb-body"
          variants={reduced ? undefined : tabSlideVariants}
          initial={reduced ? { opacity: 0 } : 'enter'}
          animate={reduced ? { opacity: 1 } : 'center'}
          exit={reduced ? { opacity: 0 } : 'exit'}
          transition={reduced ? INSTANT_TRANSITION : { duration: 0.2, ease: GLIDE_EASE }}
        >
          {tab === 'Boxes' && (
            <BoxesScreen
              activeTeam={p.activeTeam}
              pcBox={p.pcBox}
              teams={p.teams}
              onUpdateTeam={p.onUpdateTeam}
              onUpdatePcBox={p.onUpdatePcBox}
              onUpdateTeams={p.onUpdateTeams}
              onBackToMenu={p.onBackToMenu}
              onTrainPokemon={handleTrainPokemon}
            />
          )}
          {tab === 'Training' && (
            <TrainingScreen
              pokemonList={[...p.activeTeam, ...p.pcBox]}
              activeTeamIds={p.activeTeam.map((m) => m.id)}
              initialPokemonId={selectedPokemonId}
              onUpdatePokemon={p.onUpdatePokemon}
              onBackToMenu={p.onBackToMenu}
            />
          )}
          {tab === 'Damage Calc' && <BattleCalculator playerTeam={p.activeTeam} onBack={p.onBackToMenu} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
