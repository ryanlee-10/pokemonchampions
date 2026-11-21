import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon, PlayerTeam } from '../types/pokemon';
import { BoxesScreen } from '../components/BoxesScreen';
import { TrainingScreen } from '../components/TrainingScreen';
import { BattleCalculator } from '../components/BattleCalculator';
import { useAppStore } from '../app/store';

export type TeambuilderTab = 'Boxes' | 'Training' | 'Damage Calc';
const TABS: TeambuilderTab[] = ['Boxes', 'Training', 'Damage Calc'];

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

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

export const TeambuilderHub: React.FC<Props> = (p) => {
  const [tab, setTab] = useState<TeambuilderTab>(p.initialTab);
  const [selectedPokemonId, setSelectedPokemonId] = useState<string | undefined>(undefined);
  const osReduced = useReducedMotion();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const reduced = Boolean(osReduced || storeReduced);

  const handleTrainPokemon = (pkmnId: string) => {
    setSelectedPokemonId(pkmnId);
    setTab('Training');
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
              onClick={() => setTab(t)}
            >
              {isActive && (
                <motion.span
                  layoutId="tb-tab-pill"
                  className="tb-pill"
                  transition={
                    reduced
                      ? { duration: 0.01 }
                      : { type: 'spring', stiffness: 450, damping: 33, mass: 0.85 }
                  }
                />
              )}
              <span>{t}</span>
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          className="tb-body"
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 1 } : { opacity: 0, y: -5 }}
          transition={
            reduced
              ? { duration: 0.01 }
              : { duration: 0.19, ease: EASE_OUT_EXPO }
          }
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
