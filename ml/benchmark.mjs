import { performance } from 'node:perf_hooks';
import {
  resolveLeadEntranceAbilities,
  resolveTurnCore,
} from '../src/engine/battleEngine';
import {
  isMonAlive,
  sanitizeOpponentTeamForPublicInfo,
} from '../src/engine/battleEncoder';
import {
  buildCpuTeam,
  buildRandomRegMCTeam,
  chooseCpuReplacement,
  chooseCpuTurnActions,
} from '../src/engine/cpuAi';
import { NEURAL_WEIGHTS } from '../src/engine/neuralWeights';
import { calculateAllStats } from '../src/engine/statCalc';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { MOVES_DATABASE } from '../src/data/moves';
import { sanitizePokemonMoves } from '../src/utils/sanitizePokemon';

const ARCHETYPES = ['balanced', 'rain', 'trick_room', 'mega_offense'];

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function initActive(customMons, prefix, activeCount) {
  return customMons.map((rawP, idx) => {
    const p = sanitizePokemonMoves(rawP);
    const spec = POKEMON_ROSTER.find((s) => s.id === p.speciesId) || POKEMON_ROSTER[0];
    const stats = calculateAllStats(p, spec);
    return {
      instanceId: prefix + p.id,
      species: spec,
      nickname: p.nickname || spec.name,
      level: p.level || 50,
      item: p.item,
      ability: p.ability,
      maxStats: stats,
      currentHp: stats.hp,
      originalEvs: p.evs,
      originalNature: p.nature,
      statStages: { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 },
      moves: p.moves.slice(0, 4).map((mId) => {
        const moveObj = MOVES_DATABASE[mId] || MOVES_DATABASE['protect'];
        return {
          move: moveObj,
          currentPp: moveObj.maxPp || moveObj.pp,
        };
      }),
      isFainted: false,
      turnsOnField: idx < activeCount ? 1 : 0,
      activeSpriteUrl: spec.spriteUrl,
    };
  });
}

function prioritizeBench(team, activeIndices, oppTeam, oppActiveIndices, difficulty, field, format, isHost) {
  const firstBench = team.findIndex((p, i) => !activeIndices.includes(i) && isMonAlive(p));
  if (firstBench === -1) return team;
  const preferred = chooseCpuReplacement({
    cpuTeam: team,
    cpuActiveIndices: activeIndices,
    playerTeam: oppTeam,
    playerActiveIndices: oppActiveIndices,
    difficulty,
    fieldConditions: field,
    format,
    isCpuHost: isHost,
  });
  if (preferred === -1 || preferred === firstBench || activeIndices.includes(preferred)) {
    return team;
  }
  const next = [...team];
  const tmp = next[firstBench];
  next[firstBench] = next[preferred];
  next[preferred] = tmp;
  return next;
}

function sampleBenchTeam(rng, req, idx) {
  const full =
    idx % 2 === 0
      ? buildCpuTeam(ARCHETYPES[Math.floor(rng() * ARCHETYPES.length)])
      : buildRandomRegMCTeam(rng);
  const copy = [...full];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = copy[i];
    copy[i] = copy[j];
    copy[j] = t;
  }
  return copy.slice(0, req);
}

function playSingleGame(customA, customB, diffA, diffB, format, aIsHost) {
  const activeCount = format === 'Singles' ? 1 : 2;
  const initSlots = format === 'Singles' ? [0] : [0, 1];

  let teamA = initActive(customA, 'a_', activeCount);
  let teamB = initActive(customB, 'b_', activeCount);
  let activeA = [...initSlots];
  let activeB = [...initSlots];

  const hostLeads = (aIsHost ? activeA : activeB).map((i) => (aIsHost ? teamA : teamB)[i]);
  const guestLeads = (aIsHost ? activeB : activeA).map((i) => (aIsHost ? teamB : teamA)[i]);
  let field = resolveLeadEntranceAbilities(hostLeads, guestLeads, {}, () => {});

  let timeA = 0;
  let turnsA = 0;
  let timeB = 0;
  let turnsB = 0;
  let winner = null;

  for (let turn = 0; turn < 60; turn++) {
    const publicB0 = sanitizeOpponentTeamForPublicInfo(teamB, activeB);
    const publicA0 = sanitizeOpponentTeamForPublicInfo(teamA, activeA);
    teamA = prioritizeBench(teamA, activeA, publicB0, activeB, diffA, field, format, aIsHost);
    teamB = prioritizeBench(teamB, activeB, publicA0, activeA, diffB, field, format, !aIsHost);

    const publicB = sanitizeOpponentTeamForPublicInfo(teamB, activeB);
    const publicA = sanitizeOpponentTeamForPublicInfo(teamA, activeA);

    const t0 = performance.now();
    const actsA = chooseCpuTurnActions({
      cpuTeam: teamA,
      cpuActiveIndices: activeA,
      playerTeam: publicB,
      playerActiveIndices: activeB,
      fieldConditions: field,
      format,
      difficulty: diffA,
      isCpuHost: aIsHost,
    });
    timeA += performance.now() - t0;
    turnsA += 1;

    const t1 = performance.now();
    const actsB = chooseCpuTurnActions({
      cpuTeam: teamB,
      cpuActiveIndices: activeB,
      playerTeam: publicA,
      playerActiveIndices: activeA,
      fieldConditions: field,
      format,
      difficulty: diffB,
      isCpuHost: !aIsHost,
    });
    timeB += performance.now() - t1;
    turnsB += 1;

    const res = aIsHost
      ? resolveTurnCore(actsA, actsB, teamA, teamB, field, [...activeA], [...activeB], format)
      : resolveTurnCore(actsB, actsA, teamB, teamA, field, [...activeB], [...activeA], format);

    teamA = aIsHost ? res.nextHostTeam : res.nextGuestTeam;
    teamB = aIsHost ? res.nextGuestTeam : res.nextHostTeam;
    activeA = aIsHost ? res.nextHostActive : res.nextGuestActive;
    activeB = aIsHost ? res.nextGuestActive : res.nextHostActive;
    field = res.activeField;

    if (res.winner) {
      if (res.winner === 'Draw') winner = 'draw';
      else if ((aIsHost && res.winner === 'Player') || (!aIsHost && res.winner === 'Opponent')) {
        winner = 'A';
      } else {
        winner = 'B';
      }
      break;
    }
  }

  return {
    winner: winner || 'draw',
    timeA,
    turnsA,
    timeB,
    turnsB,
  };
}

function runMatchup(diffA, diffB, totalGames = 30, seedBase = 1337) {
  const rng = makeSeededRng(seedBase);
  const numPairs = Math.max(1, Math.floor(totalGames / 2));
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  let timeA = 0;
  let turnsA = 0;
  let timeB = 0;
  let turnsB = 0;

  for (let p = 0; p < numPairs; p++) {
    const format = p % 3 === 0 ? 'Singles' : 'Doubles';
    const req = format === 'Singles' ? 3 : 4;
    const team1 = sampleBenchTeam(rng, req, p);
    const team2 = sampleBenchTeam(rng, req, p + 1);

    // Game 1: A plays team1 (Host) vs B plays team2 (Guest)
    const g1 = playSingleGame(team1, team2, diffA, diffB, format, true);
    if (g1.winner === 'A') winsA += 1;
    else if (g1.winner === 'B') winsB += 1;
    else draws += 1;
    timeA += g1.timeA;
    turnsA += g1.turnsA;
    timeB += g1.timeB;
    turnsB += g1.turnsB;

    // Game 2 (Mirrored): A plays team2 (Guest) vs B plays team1 (Host)
    const g2 = playSingleGame(team2, team1, diffA, diffB, format, false);
    if (g2.winner === 'A') winsA += 1;
    else if (g2.winner === 'B') winsB += 1;
    else draws += 1;
    timeA += g2.timeA;
    turnsA += g2.turnsA;
    timeB += g2.timeB;
    turnsB += g2.turnsB;
  }

  const gamesPlayed = numPairs * 2;
  return {
    diffA,
    diffB,
    games: gamesPlayed,
    winsA,
    winsB,
    draws,
    scoreRateA: (winsA + 0.5 * draws) / gamesPlayed,
    avgMsA: timeA / Math.max(1, turnsA),
    avgMsB: timeB / Math.max(1, turnsB),
  };
}

const gamesArg = Number(process.argv[2]);
const games = Number.isFinite(gamesArg) && gamesArg >= 2 ? gamesArg : 30;

console.log(
  `Pokémon Champions Mirrored AI Benchmark (${Math.floor(games / 2) * 2} games/pair, Singles+Doubles, source=${NEURAL_WEIGHTS.source}, eps=${NEURAL_WEIGHTS.trainedEpisodes})`
);
console.log('─'.repeat(80));

const pairs = [
  ['smart', 'casual', 101],
  ['master', 'casual', 101],
  ['champion', 'casual', 101],
  ['master', 'smart', 404],
  ['champion', 'smart', 505],
  ['champion', 'master', 606],
];

for (const [a, b, seed] of pairs) {
  const r = runMatchup(a, b, games, seed);
  console.log(
    `${r.diffA.padEnd(9)} vs ${r.diffB.padEnd(8)} | ` +
      `W-L-D: ${String(r.winsA).padStart(2)}-${String(r.winsB).padStart(2)}-${String(r.draws).padStart(2)} | ` +
      `Win%: ${(r.scoreRateA * 100).toFixed(1).padStart(5)}% | ` +
      `${r.diffA}: ${r.avgMsA.toFixed(2)} ms/turn | ${r.diffB}: ${r.avgMsB.toFixed(2)} ms/turn`
  );
}
