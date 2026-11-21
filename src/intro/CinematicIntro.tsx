import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FC, PointerEvent as ReactPointerEvent, SyntheticEvent } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { ChevronRight, Sparkles, Swords } from 'lucide-react';
import type { CustomPokemon, MegaForm, PokemonSpecies } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { HELD_ITEMS } from '../data/items';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from '../battle/types';
import { ZenithLogo } from './ZenithLogo';
import { TypeRing } from './TypeRing';
import { IntroVisualizer } from './IntroVisualizer';
import {
  playCrestDrop,
  playCutInSlam,
  playIgnitionRiser,
  playShutterEnter,
} from '../audio/introSfx';
import './CinematicIntro.css';

export interface CinematicIntroProps {
  mode: 'cinematic' | 'fast';
  reducedMotion?: boolean;
  activeTeam: CustomPokemon[];
  activeTeamName: string;
  trainerName: string;
  trainerAvatar: string;
  wins: number;
  losses: number;
  onEnterMenu: () => void;
  onQuickDoubles?: () => void;
}

type IntroStage =
  | 'act1-ignite'
  | 'act1-fracture'
  | 'act2-rollcall'
  | 'act3-latch'
  | 'act3-live'
  | 'fast-ignite'
  | 'fast-crest'
  | 'reduced';

interface ResolvedSquadMember {
  key: string;
  species: PokemonSpecies;
  displayName: string;
  ability: string;
  itemName: string;
  hasItem: boolean;
  isMegaStone: boolean;
  megaForm: MegaForm | null;
  primaryType: string;
  primaryColor: string;
  secondaryColor: string;
  baseSprites: readonly string[];
  megaSprites: readonly string[];
  isAce: boolean;
  /** Horizontal offset from center in % of stage width */
  xPct: number;
  /** Vertical perspective arc lift in px (outer slots sit deeper/higher) */
  arcY: number;
  /** Hero scale factor (Ace > inner flanks > outer flanks) */
  scale: number;
  /** Stacking order so front-center Ace overlaps cleanly */
  zIndex: number;
  /** Emergence wave index (0 = Ace, 1 = inner flanks, 2 = outer flanks) */
  wave: 0 | 1 | 2;
  /** Callout pill alignment so outer edges never clip viewport */
  calloutAlign: 'left' | 'center' | 'right';
}

interface PrismBeamSpec {
  id: string;
  angleDeg: number;
  color: string;
  delaySec: number;
}

interface PrismMoteSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  color: string;
}

const SPECIES_BY_ID: ReadonlyMap<string, PokemonSpecies> = new Map(
  POKEMON_ROSTER.map((s) => [s.id, s]),
);

const ITEM_BY_ID = new Map(HELD_ITEMS.map((item) => [item.id, item]));

/** Iconic Reg M-C fallback squad used only if activeTeam is empty. */
const FALLBACK_CHAMPS: readonly { speciesId: string; item: string; ability: string }[] = [
  { speciesId: 'garchomp', item: 'garchompite_z', ability: 'Rough Skin' },
  { speciesId: 'incineroar', item: 'sitrus_berry', ability: 'Intimidate' },
  { speciesId: 'rillaboom', item: 'miracle_seed', ability: 'Grassy Surge' },
  { speciesId: 'sneasler', item: 'focus_sash', ability: 'Unburden' },
  { speciesId: 'kingambit', item: 'black_glasses', ability: 'Defiant' },
  { speciesId: 'archaludon', item: 'leftovers', ability: 'Stamina' },
];

/** 18 prismatic refraction beams — one per Pokémon type in exact 20° radial intervals. */
const PRISM_TYPE_BEAMS: readonly PrismBeamSpec[] = Object.entries(TYPE_COLORS).map(
  ([typeName, color], idx) => ({
    id: typeName,
    angleDeg: idx * 20 - 90,
    color,
    delaySec: (idx % 6) * 0.018,
  }),
);

const MOTE_PALETTE = ['#67e8f9', '#a78bfa', '#38bdf8', '#f472b6', '#fbbf24', '#c084fc'] as const;

/** Deterministic floating prism motes (zero Math.random() calls in render). */
const PRISM_MOTES: readonly PrismMoteSpec[] = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  leftPct: 4 + ((i * 37 + 11) % 92),
  sizePx: 3 + (i % 4),
  durationSec: 3.1 + ((i * 19) % 13) * 0.18,
  delaySec: ((i * 13) % 17) * 0.15,
  driftPx: (((i * 29) % 11) - 5) * 10,
  color: MOTE_PALETTE[i % MOTE_PALETTE.length],
}));

const TITLE_WORDS = ['POKÉMON', 'ZENITH'] as const;

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_SLAM: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_IRIS: [number, number, number, number] = [0.65, 0, 0.25, 1];

const IRIS_OPEN_MS = 440;
const FAST_SKIP_IRIS_MS = 280;
const REDUCED_FADE_MS = 170;

function getInitialStage(mode: 'cinematic' | 'fast', reducedMotion: boolean): IntroStage {
  if (reducedMotion) return 'reduced';
  return mode === 'fast' ? 'fast-ignite' : 'act1-ignite';
}

function getTelemetryLabel(stage: IntroStage): string {
  switch (stage) {
    case 'act1-ignite':
    case 'fast-ignite':
      return 'ACT I // PRISM CHAMBER · KEY STONE IGNITION';
    case 'act1-fracture':
      return 'ACT I // 18-TYPE PRISM REFRACTION';
    case 'act2-rollcall':
      return 'ACT II // ACTIVE SQUAD ROLL CALL';
    case 'act3-latch':
    case 'fast-crest':
      return 'ACT III // KEY STONE LATCH · ZENITH CREST';
    case 'act3-live':
      return 'PRISM CHAMBER ONLINE · SQUAD READY';
    case 'reduced':
      return 'POKÉMON ZENITH · READY';
  }
}

function resolveMegaForm(species: PokemonSpecies, heldItemId: string): MegaForm | null {
  if (!species.megaForm) return null;
  if (Array.isArray(species.megaForm)) {
    const matched = species.megaForm.find((m) => m.megaStoneId === heldItemId);
    return matched ?? species.megaForm[0] ?? null;
  }
  return species.megaForm;
}

function buildFallbackSquad(): CustomPokemon[] {
  return FALLBACK_CHAMPS.map((entry, idx) => ({
    id: `fallback_${entry.speciesId}_${idx}`,
    speciesId: entry.speciesId,
    level: 50,
    item: entry.item,
    ability: entry.ability,
    nature: 'Adamant',
    evs: { hp: 0, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 32 },
    moves: [],
  }));
}

interface FormationSlotCoords {
  xPct: number;
  arcY: number;
  scale: number;
  zIndex: number;
  wave: 0 | 1 | 2;
  calloutAlign: 'left' | 'center' | 'right';
}

/**
 * Symmetric curved horseshoe positions around the center Ace (index 0 in the output order).
 * Output array maps [ace, other0, other1, ...] -> stage coordinates.
 */
function getFormationCoords(count: number): FormationSlotCoords[] {
  const aceSlot: FormationSlotCoords = {
    xPct: 0,
    arcY: 0,
    scale: 1.22,
    zIndex: 30,
    wave: 0,
    calloutAlign: 'center',
  };

  if (count <= 1) return [aceSlot];
  if (count === 2) {
    return [
      aceSlot,
      { xPct: -24, arcY: 14, scale: 0.96, zIndex: 20, wave: 1, calloutAlign: 'center' },
    ];
  }
  if (count === 3) {
    return [
      aceSlot,
      { xPct: -27, arcY: 16, scale: 0.96, zIndex: 20, wave: 1, calloutAlign: 'center' },
      { xPct: 27, arcY: 16, scale: 0.96, zIndex: 20, wave: 1, calloutAlign: 'center' },
    ];
  }
  if (count === 4) {
    return [
      aceSlot,
      { xPct: -19, arcY: 12, scale: 0.96, zIndex: 22, wave: 1, calloutAlign: 'center' },
      { xPct: 22, arcY: 14, scale: 0.96, zIndex: 22, wave: 1, calloutAlign: 'center' },
      { xPct: -37, arcY: 28, scale: 0.86, zIndex: 14, wave: 2, calloutAlign: 'left' },
    ];
  }
  if (count === 5) {
    return [
      aceSlot,
      { xPct: -20, arcY: 12, scale: 0.96, zIndex: 22, wave: 1, calloutAlign: 'center' },
      { xPct: 20, arcY: 12, scale: 0.96, zIndex: 22, wave: 1, calloutAlign: 'center' },
      { xPct: -39, arcY: 28, scale: 0.86, zIndex: 14, wave: 2, calloutAlign: 'left' },
      { xPct: 39, arcY: 28, scale: 0.86, zIndex: 14, wave: 2, calloutAlign: 'right' },
    ];
  }
  // Full 6-Pokémon VGC squad: Ace dead-center, balanced wings spanning [-42%, +40%]
  return [
    aceSlot,
    { xPct: -17, arcY: 11, scale: 0.95, zIndex: 24, wave: 1, calloutAlign: 'center' },
    { xPct: 19, arcY: 12, scale: 0.95, zIndex: 24, wave: 1, calloutAlign: 'center' },
    { xPct: -30.5, arcY: 22, scale: 0.88, zIndex: 18, wave: 2, calloutAlign: 'center' },
    { xPct: 37.5, arcY: 28, scale: 0.85, zIndex: 14, wave: 2, calloutAlign: 'right' },
    { xPct: -42.5, arcY: 32, scale: 0.82, zIndex: 12, wave: 2, calloutAlign: 'left' },
  ];
}

function resolveSquad(activeTeam: CustomPokemon[]): ResolvedSquadMember[] {
  const source = activeTeam.length > 0 ? activeTeam.slice(0, 6) : buildFallbackSquad();

  const enriched = source.map((mon, idx) => {
    const species = SPECIES_BY_ID.get(mon.speciesId) ?? POKEMON_ROSTER[idx % POKEMON_ROSTER.length];
    const heldItem = ITEM_BY_ID.get(mon.item);
    const isMegaStone = Boolean(heldItem?.isMegaStone);
    const megaForm = resolveMegaForm(species, mon.item);
    const primaryType = species.types[0] || 'Dragon';
    const secondaryType = species.types[1] || primaryType;
    const primaryColor = TYPE_COLORS[primaryType] || '#67e8f9';
    const secondaryColor = TYPE_COLORS[secondaryType] || '#a78bfa';

    const baseUrls = getSpriteUrls(species.id);
    const baseSprites = Array.from(new Set([baseUrls.front, species.spriteUrl, baseUrls.icon]));

    const megaSprites = megaForm
      ? Array.from(
          new Set(
            [
              getSpriteUrls(species.id, megaForm.megaName).front,
              megaForm.megaSpriteUrl,
              species.spriteUrl,
              baseUrls.front,
            ].filter((u): u is string => Boolean(u)),
          ),
        )
      : baseSprites;

    return {
      key: mon.id || `${species.id}_${idx}`,
      species,
      displayName: species.name,
      ability: mon.ability || species.abilities[0] || '—',
      itemName: heldItem && heldItem.id !== 'none' ? heldItem.name : 'No Item',
      hasItem: Boolean(heldItem && heldItem.id !== 'none'),
      isMegaStone,
      megaForm,
      primaryType,
      primaryColor,
      secondaryColor,
      baseSprites,
      megaSprites,
    };
  });

  if (enriched.length === 0) return [];

  // Ace = first Pokémon holding a Mega Stone, else first with a megaForm, else slot 0
  let aceIndex = enriched.findIndex((m) => m.isMegaStone);
  if (aceIndex === -1) {
    aceIndex = enriched.findIndex((m) => m.megaForm !== null);
  }
  if (aceIndex === -1) {
    aceIndex = 0;
  }

  const ordered = [
    enriched[aceIndex],
    ...enriched.filter((_, idx) => idx !== aceIndex),
  ];

  const coords = getFormationCoords(ordered.length);

  return ordered.map((member, slotIdx) => {
    const pos = coords[slotIdx];
    return {
      ...member,
      isAce: slotIdx === 0,
      ...pos,
    };
  });
}

function handleSpriteError(
  event: SyntheticEvent<HTMLImageElement>,
  fallbacks: readonly string[],
) {
  const img = event.currentTarget;
  const currentStep = Number(img.dataset.fbStep ?? '0');
  const nextStep = currentStep + 1;
  if (nextStep < fallbacks.length) {
    img.dataset.fbStep = String(nextStep);
    img.src = fallbacks[nextStep];
  } else {
    img.style.visibility = 'hidden';
  }
}

interface KeyStoneCrystalProps {
  size?: number;
  uid: string;
  fracturing?: boolean;
}

/** Faceted iridescent Mega Key Stone crystal SVG with glowing DNA-helix core. */
const KeyStoneCrystal: FC<KeyStoneCrystalProps> = ({ size = 148, uid, fracturing = false }) => {
  const bezelGrad = `${uid}-bezel`;
  const prismCore = `${uid}-prism-core`;
  const facetA = `${uid}-facet-a`;
  const facetB = `${uid}-facet-b`;
  const dnaGradA = `${uid}-dna-a`;
  const dnaGradB = `${uid}-dna-b`;

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`pc-keystone-svg ${fracturing ? 'is-fracturing' : ''}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bezelGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="30%" stopColor="#64748b" />
          <stop offset="55%" stopColor="#1e293b" />
          <stop offset="82%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#f8fafc" />
        </linearGradient>
        <radialGradient id={prismCore} cx="46%" cy="42%" r="54%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="26%" stopColor="#a5f3fc" />
          <stop offset="54%" stopColor="#818cf8" />
          <stop offset="78%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#0f172a" />
        </radialGradient>
        <linearGradient id={facetA} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.68" />
          <stop offset="50%" stopColor="#c084fc" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#fb7185" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id={facetB} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.52" />
          <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#a855f7" stopOpacity="0.62" />
        </linearGradient>
        <linearGradient id={dnaGradA} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="50%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f472b6" />
        </linearGradient>
        <linearGradient id={dnaGradB} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="50%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>

      {/* Outer gunmetal hexagonal Key Stone ring */}
      <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(103, 232, 249, 0.35)" strokeWidth="2" strokeDasharray="10 6" />
      <polygon
        points="100,14 174,57 174,143 100,186 26,143 26,57"
        fill="rgba(10, 14, 32, 0.85)"
        stroke={`url(#${bezelGrad})`}
        strokeWidth="5"
        strokeLinejoin="round"
      />

      {/* Inner Iridescent Crystal Sphere */}
      <circle cx="100" cy="100" r="64" fill={`url(#${prismCore})`} />

      {/* Geometric Crystal Facet Cuts */}
      <polygon points="100,36 146,66 100,100 54,66" fill={`url(#${facetA})`} />
      <polygon points="146,66 154,128 100,100" fill={`url(#${facetB})`} />
      <polygon points="54,66 46,128 100,100" fill={`url(#${facetB})`} />
      <polygon points="46,128 100,164 154,128 100,100" fill={`url(#${facetA})`} opacity="0.72" />
      <polygon
        points="100,38 144,68 150,126 100,162 50,126 56,68"
        fill="none"
        stroke="rgba(255, 255, 255, 0.45)"
        strokeWidth="1.5"
      />

      {/* Glowing Mega Evolution DNA-Helix Infinity Core */}
      <g
        fill="none"
        strokeLinecap="round"
        style={{ filter: 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.95))' }}
      >
        <path
          d="M 68 74 C 84 62, 116 62, 132 74 C 148 86, 148 114, 132 126 C 116 138, 84 114, 68 126 C 52 114, 52 86, 68 74 Z"
          stroke={`url(#${dnaGradA})`}
          strokeWidth="6.5"
        />
        <path
          d="M 132 74 C 116 62, 84 86, 68 74 C 52 86, 52 114, 68 126 C 84 138, 116 138, 132 126"
          stroke={`url(#${dnaGradB})`}
          strokeWidth="4.2"
          opacity="0.92"
        />
        <line x1="84" y1="86" x2="116" y2="114" stroke="#ffffff" strokeWidth="2.4" opacity="0.85" />
        <line x1="116" y1="86" x2="84" y2="114" stroke="#ffffff" strokeWidth="2.4" opacity="0.85" />
      </g>

      {/* Specular Crystal Glints */}
      <path d="M 64 56 A 46 46 0 0 1 116 46" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="100" cy="100" r="10" fill="#ffffff" opacity={fracturing ? 1 : 0.72} />
    </svg>
  );
};

/**
 * "The Prism Chamber · Live Squad Roll Call"
 * Personalized 3-Act Pokémon Zenith intro featuring your actual Active Squad,
 * glowing Mega Key Stone crystal, Ace Mega DNA pulse preview, VGC Trainer Passport,
 * live interactive hovering squad on the Title Stage, and a Pokéball Iris Gate exit.
 */
export const CinematicIntro: FC<CinematicIntroProps> = ({
  mode,
  reducedMotion = false,
  activeTeam,
  activeTeamName,
  trainerName,
  trainerAvatar,
  wins,
  losses,
  onEnterMenu,
  onQuickDoubles,
}) => {
  const rawUid = useId();
  const uid = `pc-${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const squad = useMemo(() => resolveSquad(activeTeam), [activeTeam]);
  const ace = squad[0] ?? null;

  const displayTrainer = (trainerName || 'Trainer').trim() || 'Trainer';
  const displayAvatar = (trainerAvatar || '⚡').trim() || '⚡';
  const displayTeamName = (activeTeamName || 'Alpha Squad').trim() || 'Alpha Squad';
  const vgcRecord = `${wins}W-${losses}L`;

  const [stage, setStage] = useState<IntroStage>(() => getInitialStage(mode, reducedMotion));
  const [visibleWave, setVisibleWave] = useState<number>(-1);
  const [aceMegaPulse, setAceMegaPulse] = useState(false);
  const [impactPulse, setImpactPulse] = useState(false);
  const [showImpactBurst, setShowImpactBurst] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [fastExit, setFastExit] = useState(false);
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const exitingRef = useRef(false);
  const completedRef = useRef(false);
  const impactTriggeredRef = useRef(false);

  // Subtle 3D cursor tilt for Act III Live Title Stage Crest
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, { stiffness: 150, damping: 22 });
  const springY = useSpring(pointerY, { stiffness: 150, damping: 22 });
  const crestRotateY = useTransform(springX, [-1, 1], [-14, 14]);
  const crestRotateX = useTransform(springY, [-1, 1], [12, -12]);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((delayMs: number, fn: () => void) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
    return id;
  }, []);

  const triggerExit = useCallback(
    (target: 'menu' | 'doubles', isQuickSkip: boolean) => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      clearAllTimers();
      setExiting(true);
      setFastExit(isQuickSkip);
      setInspectedKey(null);
      if (!reducedMotion) {
        playShutterEnter();
      }

      const waitMs = reducedMotion
        ? REDUCED_FADE_MS
        : isQuickSkip
          ? FAST_SKIP_IRIS_MS
          : IRIS_OPEN_MS;

      schedule(waitMs, () => {
        if (completedRef.current) return;
        completedRef.current = true;
        if (target === 'doubles' && onQuickDoubles) {
          onQuickDoubles();
        } else {
          onEnterMenu();
        }
      });
    },
    [clearAllTimers, onEnterMenu, onQuickDoubles, reducedMotion, schedule],
  );

  const jumpToLiveStage = useCallback(() => {
    if (exitingRef.current || reducedMotion || mode !== 'cinematic') return;
    if (stage === 'act3-live') return;
    clearAllTimers();
    setStage('act3-live');
    setVisibleWave(2);
    setAceMegaPulse(false);
    setImpactPulse(true);
    setShowImpactBurst(true);
    if (!impactTriggeredRef.current) {
      impactTriggeredRef.current = true;
      playCrestDrop();
      setShaking(true);
      schedule(380, () => setShaking(false));
    }
  }, [clearAllTimers, mode, reducedMotion, schedule, stage]);

  // Preload active squad sprites & Ace Mega sprite during Act I so Act II materializes instantaneously
  useEffect(() => {
    if (reducedMotion) return;
    const urls: string[] = [];
    for (const member of squad) {
      if (member.baseSprites[0]) urls.push(member.baseSprites[0]);
      if (member.isAce && member.megaForm && member.megaSprites[0]) {
        urls.push(member.megaSprites[0]);
      }
    }
    const imgs = urls.map((src) => {
      const img = new Image();
      img.src = src;
      return img;
    });
    return () => {
      for (const img of imgs) {
        img.src = '';
      }
    };
  }, [reducedMotion, squad]);

  // Main 3-Act Prism Chamber Timeline Scheduler
  useEffect(() => {
    if (reducedMotion) {
      schedule(180, () => triggerExit('menu', true));
      return () => clearAllTimers();
    }

    if (mode === 'fast') {
      // Fast mode (~1.35s total): quick Key Stone pulse -> Crest & Ace flash -> Pokéball Iris Gate auto-exit
      playIgnitionRiser();
      schedule(460, () => {
        impactTriggeredRef.current = true;
        setStage('fast-crest');
        setImpactPulse(true);
        setShowImpactBurst(true);
        playCrestDrop();
      });
      schedule(920, () => triggerExit('menu', false));
      return () => clearAllTimers();
    }

    // Full Cinematic Mode ("The Prism Chamber · Live Squad Roll Call")
    // Act I — Key Stone Ignition (0.0s – 1.3s)
    playIgnitionRiser();

    schedule(900, () => {
      setStage('act1-fracture');
    });

    // Act II — Your Active Squad Roll Call (1.3s – 3.3s)
    schedule(1300, () => {
      setStage('act2-rollcall');
      setVisibleWave(0);
      playCutInSlam(0);
    });
    schedule(1620, () => {
      setVisibleWave(1);
      playCutInSlam(1);
    });
    schedule(1940, () => {
      setVisibleWave(2);
      playCutInSlam(2);
    });

    // Ace Mega Evolution DNA Flash (2.22s – 3.02s)
    schedule(2220, () => {
      setAceMegaPulse(true);
    });
    schedule(3020, () => {
      setAceMegaPulse(false);
    });

    // Act III — Mechanical Pokéball Latch & Live Interactive Title Stage (3.3s+)
    schedule(3300, () => {
      impactTriggeredRef.current = true;
      setStage('act3-latch');
      setImpactPulse(true);
      setShowImpactBurst(true);
      setShaking(true);
      playCrestDrop();
    });
    schedule(3680, () => {
      setShaking(false);
    });
    schedule(3780, () => {
      setStage('act3-live');
    });

    return () => clearAllTimers();
  }, [clearAllTimers, mode, reducedMotion, schedule, triggerExit]);

  // Global keyboard controls (Escape = Skip anywhere, Space/Enter = FF to Title Stage or Enter Stadium)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (exitingRef.current) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        triggerExit('menu', true);
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        if (reducedMotion || mode === 'fast') {
          e.preventDefault();
          triggerExit('menu', true);
          return;
        }

        if (stage !== 'act3-live') {
          e.preventDefault();
          jumpToLiveStage();
          return;
        }

        // Respect focused secondary/skip/squad buttons when tabbed to them
        const activeEl = document.activeElement;
        if (activeEl instanceof HTMLButtonElement && activeEl.dataset.pcAction === 'custom') {
          return;
        }
        e.preventDefault();
        triggerExit('menu', false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jumpToLiveStage, mode, reducedMotion, stage, triggerExit]);

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (stage !== 'act3-live' || reducedMotion || exitingRef.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      pointerX.set(Math.max(-1, Math.min(1, nx)));
      pointerY.set(Math.max(-1, Math.min(1, ny)));
    },
    [pointerX, pointerY, reducedMotion, stage],
  );

  const handlePointerLeave = useCallback(() => {
    pointerX.set(0);
    pointerY.set(0);
  }, [pointerX, pointerY]);

  const handleBackdropClick = useCallback(() => {
    if (exitingRef.current) return;
    if (reducedMotion || mode === 'fast') {
      triggerExit('menu', true);
      return;
    }
    if (stage !== 'act3-live') {
      jumpToLiveStage();
    } else {
      setInspectedKey(null);
    }
  }, [jumpToLiveStage, mode, reducedMotion, stage, triggerExit]);

  const showArenaFloor =
    !reducedMotion &&
    (stage === 'act1-fracture' ||
      stage === 'act2-rollcall' ||
      stage === 'act3-latch' ||
      stage === 'act3-live' ||
      stage === 'fast-crest');

  const isTitleStage = stage === 'act3-latch' || stage === 'act3-live';
  const isClickableFastForward =
    !exiting && (stage !== 'act3-live' || mode === 'fast' || reducedMotion);

  const irisDurationSec = fastExit ? FAST_SKIP_IRIS_MS / 1000 : IRIS_OPEN_MS / 1000;
  const irisMaskId = `${uid}-iris-mask`;
  const chamberBgGradId = `${uid}-chamber-bg`;
  const irisRingGradId = `${uid}-iris-ring`;

  const rootClassName = [
    'pc-root',
    exiting ? 'is-exiting' : '',
    fastExit ? 'is-fast-exit' : '',
    reducedMotion ? 'is-reduced' : '',
    isClickableFastForward ? 'is-clickable' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <motion.div
      className={rootClassName}
      role="dialog"
      aria-modal="true"
      aria-label="Pokémon Zenith Prism Chamber Intro"
      onClick={handleBackdropClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reducedMotion ? 0.16 : 0.12 } }}
    >
      {/* ====================================================================
          Pitch-Obsidian Prism Chamber Backdrop with Pokéball Iris Cutout Mask
          Opens a true geometric circle from center to reveal live Main Menu!
         ==================================================================== */}
      <svg
        className="pc-chamber-backdrop"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={chamberBgGradId} cx="50%" cy="46%" r="68%">
            <stop offset="0%" stopColor="#0e132b" />
            <stop offset="46%" stopColor="#060816" />
            <stop offset="100%" stopColor="#020309" />
          </radialGradient>
          <mask id={irisMaskId}>
            <rect x="0" y="0" width="100" height="100" fill="#ffffff" />
            <motion.circle
              cx="50"
              cy="50"
              fill="#000000"
              initial={{ r: 0 }}
              animate={{ r: exiting && !reducedMotion ? 78 : 0 }}
              transition={{ duration: irisDurationSec, ease: EASE_IRIS }}
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100"
          height="100"
          fill={`url(#${chamberBgGradId})`}
          mask={reducedMotion ? undefined : `url(#${irisMaskId})`}
        />
      </svg>

      {/* ====================================================================
          Pokéball Center-Button Iris Gate Exit Overlay (clip-path: circle(...))
         ==================================================================== */}
      {exiting && !reducedMotion && (
        <div className="pc-iris-gate-layer" aria-hidden="true">
          {/* Expanding clip-path: circle(...) prismatic Pokéball portal aura */}
          <motion.div
            className="pc-iris-clip-portal"
            initial={{ clipPath: 'circle(0% at 50% 50%)', opacity: 0.95 }}
            animate={{ clipPath: 'circle(150% at 50% 50%)', opacity: 0 }}
            transition={{ duration: irisDurationSec, ease: EASE_IRIS }}
          />
          {/* Expanding luminous Pokéball Iris Aperture Ring + Equator Flash */}
          <svg
            className="pc-iris-ring-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <linearGradient id={irisRingGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#67e8f9" />
                <stop offset="50%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#f472b6" />
              </linearGradient>
            </defs>
            <motion.line
              x1="0"
              y1="50"
              x2="100"
              y2="50"
              stroke={`url(#${irisRingGradId})`}
              strokeWidth="0.45"
              initial={{ opacity: 0.95 }}
              animate={{ opacity: 0 }}
              transition={{ duration: irisDurationSec * 0.72, ease: EASE_OUT_EXPO }}
            />
            <motion.circle
              cx="50"
              cy="50"
              fill="none"
              stroke={`url(#${irisRingGradId})`}
              strokeWidth="1.25"
              initial={{ r: 2.5, opacity: 1 }}
              animate={{ r: 78, opacity: 0 }}
              transition={{ duration: irisDurationSec, ease: EASE_IRIS }}
            />
            <motion.circle
              cx="50"
              cy="50"
              fill="none"
              stroke="rgba(167, 139, 250, 0.85)"
              strokeWidth="0.45"
              strokeDasharray="3 2"
              initial={{ r: 4, opacity: 0.9 }}
              animate={{ r: 84, opacity: 0 }}
              transition={{ duration: irisDurationSec, ease: EASE_IRIS }}
            />
          </svg>
        </div>
      )}

      {/* Persistent Top Broadcast Telemetry + Always-Visible SKIP [ESC] */}
      <div className="pc-topbar">
        <div className="pc-live-chip" aria-live="polite">
          <span className="pc-live-dot" aria-hidden="true" />
          <span>{getTelemetryLabel(stage)}</span>
        </div>

        <button
          type="button"
          className="pc-skip-btn"
          data-pc-action="custom"
          onClick={(e) => {
            e.stopPropagation();
            triggerExit('menu', true);
          }}
        >
          <span>SKIP</span>
          <span className="pc-skip-key">ESC</span>
        </button>
      </div>

      {/* Main Kinetic Prism Chamber Stage */}
      <div className={`pc-stage ${shaking && !reducedMotion ? 'is-shaking' : ''}`}>
        {/* Subtle Prismatic Chamber Grid & Emerging 3D Arena Floor */}
        <div className={`pc-horizon-beam ${showArenaFloor ? 'is-visible' : ''}`} aria-hidden="true" />
        <div className={`pc-floor-wrap ${showArenaFloor ? 'is-visible' : ''}`} aria-hidden="true">
          <div className="pc-floor-grid" />
        </div>

        {/* Floating Deterministic Prism Motes */}
        {!reducedMotion && (isTitleStage || stage === 'act2-rollcall' || stage === 'fast-crest') && (
          <div className="pc-motes" aria-hidden="true">
            {PRISM_MOTES.map((m) => (
              <span
                key={m.id}
                className="pc-mote"
                style={
                  {
                    left: `${m.leftPct}%`,
                    width: `${m.sizePx}px`,
                    height: `${m.sizePx}px`,
                    '--pc-mote-color': m.color,
                    '--pc-mote-dur': `${m.durationSec}s`,
                    '--pc-mote-delay': `${m.delaySec}s`,
                    '--pc-mote-drift': `${m.driftPx}px`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/* ================================================================
            ACT I — Key Stone Ignition (0.0s – 1.3s) & Fast Ignite
           ================================================================ */}
        <AnimatePresence>
          {(stage === 'act1-ignite' || stage === 'act1-fracture' || stage === 'fast-ignite') &&
            !reducedMotion && (
              <motion.div
                key="act1"
                className="pc-act1"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.24 } }}
                exit={{ opacity: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
              >
                {/* Rainbow Conic Refraction Rays */}
                <div
                  className={`pc-conic-rays ${stage === 'act1-fracture' ? 'is-flaring' : ''}`}
                  aria-hidden="true"
                />

                {/* Dual Orbiting DNA-Helix Mega Energy Ribbons */}
                <div className="pc-dna-orbits" aria-hidden="true">
                  <div className="pc-dna-orbit pc-dna-orbit--a">
                    <span className="pc-dna-node pc-dna-node--cyan" />
                    <span className="pc-dna-node pc-dna-node--pink" />
                  </div>
                  <div className="pc-dna-orbit pc-dna-orbit--b">
                    <span className="pc-dna-node pc-dna-node--gold" />
                    <span className="pc-dna-node pc-dna-node--violet" />
                  </div>
                </div>

                {/* Double Stadium Heartbeat Pulse Rings ("lub-dub") */}
                <div className="pc-heartbeat-layer" aria-hidden="true">
                  <span className="pc-heartbeat-ring pc-heartbeat-ring--lub" />
                  <span className="pc-heartbeat-ring pc-heartbeat-ring--dub" />
                </div>

                {/* 0.9s Fracture: 18 Prismatic Type Beams Shooting Across Viewport */}
                {(stage === 'act1-fracture' || stage === 'fast-ignite') && (
                  <div className="pc-prism-beams" aria-hidden="true">
                    {PRISM_TYPE_BEAMS.map((beam) => (
                      <div
                        key={beam.id}
                        className="pc-beam-pivot"
                        style={{ transform: `rotate(${beam.angleDeg}deg)` }}
                      >
                        <motion.div
                          className="pc-beam-ray"
                          style={{ '--beam-color': beam.color } as CSSProperties}
                          initial={{ scaleX: 0, opacity: 0 }}
                          animate={{
                            scaleX: [0, 1.05, 1.2],
                            opacity: stage === 'fast-ignite' ? [0, 0.55, 0] : [0, 0.95, 0.35],
                          }}
                          transition={{
                            duration: stage === 'fast-ignite' ? 0.42 : 0.44,
                            delay: stage === 'fast-ignite' ? 0.14 + beam.delaySec : beam.delaySec,
                            ease: EASE_OUT_EXPO,
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Suspended Faceted Iridescent Mega Key Stone Crystal */}
                <div className="pc-keystone-center">
                  <motion.div
                    className="pc-keystone-motion"
                    initial={{ scale: 0.72, opacity: 0 }}
                    animate={
                      stage === 'act1-fracture'
                        ? { scale: [1.04, 1.26, 0.92], opacity: [1, 1, 0.85] }
                        : { scale: [0.88, 1.09, 0.96, 1.13, 1.0], opacity: 1 }
                    }
                    transition={
                      stage === 'act1-fracture'
                        ? { duration: 0.38, ease: EASE_OUT_EXPO }
                        : {
                            duration: 0.86,
                            times: [0, 0.22, 0.42, 0.64, 1],
                            ease: EASE_OUT_EXPO,
                          }
                    }
                  >
                    <KeyStoneCrystal
                      size={162}
                      uid={`${uid}-act1`}
                      fracturing={stage === 'act1-fracture'}
                    />
                  </motion.div>
                </div>

                {/* Subtle Chamber Caption */}
                <motion.div
                  className="pc-chamber-caption"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: 0.12, ease: EASE_OUT_EXPO }}
                >
                  <span className="pc-chamber-caption-kicker">MEGA KEY STONE RESONANCE</span>
                  <span className="pc-chamber-caption-sub">INITIALIZING PRISM CHAMBER</span>
                </motion.div>
              </motion.div>
            )}
        </AnimatePresence>

        {/* ================================================================
            ACT II — Your Active Squad Roll Call (1.3s – 3.3s)
           ================================================================ */}
        <AnimatePresence>
          {stage === 'act2-rollcall' && !reducedMotion && (
            <motion.div
              key="act2"
              className="pc-act2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2 } }}
              exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
            >
              {/* Sweeping Stadium Floodlights */}
              <div className="pc-floodlights" aria-hidden="true">
                <div className="pc-floodlight pc-floodlight--left" />
                <div className="pc-floodlight pc-floodlight--right" />
              </div>

              {/* Ambient Holographic Rotating TypeRing */}
              <div className="pc-ambient-ring" aria-hidden="true">
                <TypeRing ambient />
              </div>

              {/* Roll Call Header */}
              <motion.div
                className="pc-rollcall-header"
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
              >
                <span className="pc-header-bar" aria-hidden="true" />
                <span>ACTIVE SQUAD ROLL CALL · {displayTeamName.toUpperCase()}</span>
                <span className="pc-header-bar pc-header-bar--right" aria-hidden="true" />
              </motion.div>

              {/* 3D Curved Holographic Arena Stage with Your Actual Active Squad */}
              <div className="pc-rollcall-arena">
                <div className="pc-holo-disc" aria-hidden="true" />

                <div className="pc-formation-stage pc-formation-stage--act2">
                  {squad.map((member) => {
                    const isVisible = visibleWave >= member.wave;
                    const showMegaNow = member.isAce && Boolean(member.megaForm) && aceMegaPulse;
                    const activeSprites = showMegaNow ? member.megaSprites : member.baseSprites;
                    const slotStyle = {
                      left: `calc(50% + ${member.xPct}%)`,
                      bottom: `${member.arcY}px`,
                      zIndex: member.zIndex,
                      '--mon-color': member.primaryColor,
                      '--mon-color-2': member.secondaryColor,
                      '--mon-scale': member.scale,
                    } as CSSProperties;

                    return (
                      <div key={member.key} className="pc-slot-anchor" style={slotStyle}>
                        <div className="pc-slot-center">
                          {isVisible && (
                            <motion.div
                              className={`pc-slot-motion ${member.isAce ? 'is-ace' : ''}`}
                              initial={{ opacity: 0, y: -64, scale: 0.84 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={{ duration: 0.36, ease: EASE_SLAM }}
                            >
                              {/* Vertical Pokéball Light Pillar */}
                              <div className="pc-pillar-beam" aria-hidden="true" />
                              <div className="pc-pillar-pad" aria-hidden="true">
                                <span className="pc-pokeball-glyph" />
                              </div>

                              {/* Ace Mega Evolution DNA Flash Rings & Badge */}
                              {member.isAce && member.megaForm && aceMegaPulse && (
                                <motion.div
                                  className="pc-mega-dna-burst"
                                  aria-hidden="true"
                                  initial={{ opacity: 0, scale: 0.6 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                                >
                                  <span className="pc-mega-ring pc-mega-ring--outer" />
                                  <span className="pc-mega-ring pc-mega-ring--inner" />
                                  <span className="pc-mega-flash-core" />
                                </motion.div>
                              )}

                              {member.isAce && member.megaForm && aceMegaPulse && (
                                <motion.div
                                  className="pc-mega-banner"
                                  initial={{ opacity: 0, y: 10, scale: 0.9 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                                >
                                  <Sparkles size={11} />
                                  <span>{member.megaForm.megaName.toUpperCase()}</span>
                                </motion.div>
                              )}

                              {/* Animated Showdown Sprite (pulses to Mega during DNA flash) */}
                              <div className={`pc-sprite-frame ${showMegaNow ? 'is-mega-active' : ''}`}>
                                <img
                                  key={showMegaNow ? `${member.key}-mega` : `${member.key}-base`}
                                  className="pc-mon-sprite"
                                  src={activeSprites[0]}
                                  alt={showMegaNow && member.megaForm ? member.megaForm.megaName : member.displayName}
                                  onError={(e) => handleSpriteError(e, activeSprites)}
                                />
                              </div>

                              {/* Compact Name Plate */}
                              <div className="pc-slot-plate">
                                {member.isAce && <span className="pc-ace-tag">ACE</span>}
                                <span className="pc-slot-name">
                                  {showMegaNow && member.megaForm
                                    ? member.megaForm.megaName
                                    : member.displayName}
                                </span>
                              </div>
                            </motion.div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Official VGC Broadcast Lower-Third Banner */}
              <motion.div
                className="pc-vgc-lower-third"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: 0.14, ease: EASE_OUT_EXPO }}
              >
                <div className="pc-vgc-card">
                  <div className="pc-vgc-eyebrow">
                    <span className="pc-vgc-live-tag">LIVE</span>
                    <span>CHAMPIONS BROADCAST · PRISM CHAMBER FEED</span>
                  </div>
                  <div className="pc-vgc-headline">
                    <span className="pc-vgc-avatar" aria-hidden="true">{displayAvatar}</span>
                    <span>
                      CHALLENGER: {displayTrainer.toUpperCase()} · {displayTeamName.toUpperCase()} ·{' '}
                      <strong className="pc-vgc-record">{vgcRecord}</strong> · REG M-C
                    </span>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================================================================
            ACT III — Mechanical Pokéball Latch & Live Interactive Title Stage
           ================================================================ */}
        {isTitleStage && !reducedMotion && (
          <motion.div
            className="pc-act3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
          >
            {/* Chromatic Impact Flash + Radial Shockwave Rings on Key Stone Latch */}
            {showImpactBurst && (
              <>
                <motion.div
                  className="pc-impact-flash"
                  aria-hidden="true"
                  initial={{ opacity: 0.86 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                />
                <div className="pc-shockwave-layer" aria-hidden="true">
                  <motion.div
                    className="pc-shockwave-ring pc-shockwave-ring--cyan"
                    initial={{ scale: 0.25, opacity: 0.95 }}
                    animate={{ scale: 2.8, opacity: 0 }}
                    transition={{ duration: 0.72, ease: EASE_OUT_EXPO }}
                  />
                  <motion.div
                    className="pc-shockwave-ring pc-shockwave-ring--prism"
                    initial={{ scale: 0.2, opacity: 0.85 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    transition={{ duration: 0.62, delay: 0.06, ease: EASE_OUT_EXPO }}
                  />
                </div>
              </>
            )}

            {/* ZONE 1: Upper-Center Zenith Crest + Kinetic Title */}
            <div className="pc-hero-zone">
              <div className="pc-crest-box">
                <div className="pc-crest-scale-wrap">
                  <motion.div
                    className="pc-crest-tilt"
                    style={{
                      rotateY: stage === 'act3-live' ? crestRotateY : 0,
                      rotateX: stage === 'act3-live' ? crestRotateX : 0,
                    }}
                    initial={{ scale: 1.48, y: -42, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    transition={{ duration: 0.48, ease: EASE_SLAM }}
                  >
                    <div className="pc-visualizer-wrap" aria-hidden="true">
                      <IntroVisualizer
                        size={380}
                        energy={0.78}
                        pulse={impactPulse}
                        reducedMotion={reducedMotion}
                      />
                    </div>
                    <div className="pc-logo-wrap">
                      <ZenithLogo size={220} sheen impactGlow showText={false} />
                      {/* Key Stone mechanically snapping into Pokéball center button */}
                      <motion.div
                        className="pc-latch-keystone"
                        aria-hidden="true"
                        initial={{ scale: 2.1, y: 120, opacity: 1 }}
                        animate={{ scale: 0.45, y: 0, opacity: 0 }}
                        transition={{ duration: 0.42, ease: EASE_SLAM }}
                      >
                        <KeyStoneCrystal size={62} uid={`${uid}-latch`} fracturing />
                      </motion.div>
                      <motion.span
                        className="pc-latch-core-flash"
                        aria-hidden="true"
                        initial={{ scale: 2.2, opacity: 1 }}
                        animate={{ scale: 1, opacity: 0 }}
                        transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                      />
                    </div>
                  </motion.div>
                </div>
              </div>

              {/* Crisp Kinetic Title & Regulation Badge */}
              <div className="pc-title-block">
                <h1 className="pc-kinetic-title" aria-label="Pokémon Zenith">
                  {TITLE_WORDS.map((word, wordIdx) => (
                    <span
                      key={word}
                      className={`pc-title-word ${wordIdx === 1 ? 'pc-title-word--zenith' : ''}`}
                    >
                      {Array.from(word).map((ch, charIdx) => (
                        <motion.span
                          key={`${word}-${charIdx}`}
                          className="pc-title-char"
                          initial={{ opacity: 0, y: 18, scale: 0.88 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{
                            duration: 0.34,
                            delay: 0.08 + (wordIdx * 7 + charIdx) * 0.022,
                            ease: EASE_OUT_EXPO,
                          }}
                        >
                          {ch}
                        </motion.span>
                      ))}
                    </span>
                  ))}
                </h1>

                <motion.div
                  className="pc-reg-badge"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.24, ease: EASE_OUT_EXPO }}
                >
                  <span>REGULATION SET M-C · CHAMPIONS STADIUM</span>
                </motion.div>
              </div>
            </div>

            {/* ZONE 2: Primary Action Buttons (Cleanly between Crest & Live Squad Stage) */}
            <motion.div
              className="pc-cta-zone"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.28, ease: EASE_OUT_EXPO }}
            >
              <div className="pc-cta-row">
                <button
                  type="button"
                  className="pc-btn-primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerExit('menu', false);
                  }}
                >
                  <span className="pc-btn-primary-sheen" aria-hidden="true" />
                  <span>ENTER STADIUM</span>
                  <ChevronRight size={17} strokeWidth={2.6} />
                </button>

                {onQuickDoubles && (
                  <button
                    type="button"
                    className="pc-btn-secondary"
                    data-pc-action="custom"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerExit('doubles', false);
                    }}
                  >
                    <Swords size={15} strokeWidth={2.3} />
                    <span>QUICK DOUBLES</span>
                  </button>
                )}
              </div>

              <div className="pc-passport-strip">
                <span className="pc-passport-avatar" aria-hidden="true">{displayAvatar}</span>
                <span>
                  {displayTrainer.toUpperCase()} · {displayTeamName.toUpperCase()} ·{' '}
                  <strong>{vgcRecord}</strong>
                </span>
                <span className="pc-passport-sep" aria-hidden="true">·</span>
                <span className="pc-passport-hint">HOVER SQUAD TO INSPECT</span>
              </div>
            </motion.div>

            {/* ZONE 3: Lower Arena Stage — Live Interactive Active Squad */}
            <motion.div
              className="pc-live-squad-zone"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.2, ease: EASE_OUT_EXPO }}
            >
              <div className="pc-holo-disc pc-holo-disc--live" aria-hidden="true" />

              <div className="pc-formation-stage pc-formation-stage--live">
                {squad.map((member) => {
                  const isActive = inspectedKey === member.key;
                  const showMegaPreview = isActive && member.isAce && Boolean(member.megaForm);
                  const activeSprites = showMegaPreview ? member.megaSprites : member.baseSprites;
                  const slotStyle = {
                    left: `calc(50% + ${member.xPct}%)`,
                    bottom: `${Math.round(member.arcY * 0.72)}px`,
                    zIndex: isActive ? 60 : member.zIndex,
                    '--mon-color': member.primaryColor,
                    '--mon-color-2': member.secondaryColor,
                    '--mon-scale': member.scale,
                  } as CSSProperties;

                  return (
                    <div key={member.key} className="pc-slot-anchor" style={slotStyle}>
                      <div className="pc-slot-center">
                        <motion.button
                          type="button"
                          className={`pc-live-mon-btn ${member.isAce ? 'is-ace' : ''} ${isActive ? 'is-inspected' : ''}`}
                          data-pc-action="custom"
                          aria-label={`${member.displayName}, Ability: ${member.ability}, Item: ${member.itemName}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedKey((prev) => (prev === member.key ? null : member.key));
                          }}
                          onMouseEnter={() => setInspectedKey(member.key)}
                          onMouseLeave={() =>
                            setInspectedKey((prev) => (prev === member.key ? null : prev))
                          }
                          onFocus={() => setInspectedKey(member.key)}
                          onBlur={() =>
                            setInspectedKey((prev) => (prev === member.key ? null : prev))
                          }
                          animate={{
                            y: isActive ? -14 : 0,
                            scale: isActive ? 1.15 : 1,
                          }}
                          transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                        >
                          {/* Floating Inspection Callout Pill */}
                          <AnimatePresence>
                            {isActive && (
                              <div className={`pc-callout-anchor pc-callout-anchor--${member.calloutAlign}`}>
                                <motion.div
                                  className="pc-callout-pill"
                                  role="tooltip"
                                  initial={{ opacity: 0, y: 8, scale: 0.92 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  exit={{ opacity: 0, y: 6, scale: 0.94 }}
                                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                >
                                  <span className="pc-callout-species">
                                    {showMegaPreview && member.megaForm
                                      ? member.megaForm.megaName
                                      : member.displayName}
                                  </span>
                                  <span className="pc-callout-dot" aria-hidden="true">·</span>
                                  <span className="pc-callout-ability">{member.ability}</span>
                                  <span className="pc-callout-dot" aria-hidden="true">·</span>
                                  <span
                                    className={`pc-callout-item ${member.isMegaStone ? 'is-mega-stone' : ''}`}
                                  >
                                    {member.itemName}
                                  </span>
                                </motion.div>
                              </div>
                            )}
                          </AnimatePresence>

                          {/* Type-Colored Radial Halo (ignites on hover/focus) */}
                          <span className="pc-mon-halo" aria-hidden="true" />
                          <span className="pc-mon-pad" aria-hidden="true" />

                          {/* Live Sprite */}
                          <span className={`pc-sprite-frame pc-sprite-frame--live ${showMegaPreview ? 'is-mega-active' : ''}`}>
                            <img
                              key={showMegaPreview ? `${member.key}-live-mega` : `${member.key}-live-base`}
                              className="pc-mon-sprite"
                              src={activeSprites[0]}
                              alt={member.displayName}
                              onError={(e) => handleSpriteError(e, activeSprites)}
                            />
                          </span>

                          {/* Subtle Mini Label */}
                          <span className="pc-live-mon-label">
                            {member.isAce && <span className="pc-ace-dot" aria-hidden="true" />}
                            <span>{member.displayName}</span>
                          </span>
                        </motion.button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* ================================================================
            FAST MODE CREST & ACE FLASH (~0.46s – 1.35s)
           ================================================================ */}
        {stage === 'fast-crest' && !reducedMotion && (
          <motion.div
            className="pc-fast-stage"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <div className="pc-fast-crest-stack">
              <div className="pc-visualizer-wrap" aria-hidden="true">
                <IntroVisualizer size={340} energy={0.9} pulse={impactPulse} reducedMotion={false} />
              </div>
              <ZenithLogo size={190} sheen impactGlow showText={false} />
              {ace && (
                <motion.div
                  className="pc-fast-ace-badge"
                  initial={{ opacity: 0, y: 14, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                >
                  <img
                    className="pc-fast-ace-img"
                    src={ace.megaForm ? ace.megaSprites[0] : ace.baseSprites[0]}
                    alt={ace.displayName}
                    onError={(e) =>
                      handleSpriteError(e, ace.megaForm ? ace.megaSprites : ace.baseSprites)
                    }
                  />
                  <div className="pc-fast-ace-meta">
                    <span className="pc-fast-ace-kicker">
                      {displayAvatar} {displayTrainer.toUpperCase()} · {displayTeamName.toUpperCase()}
                    </span>
                    <span className="pc-fast-ace-title">POKÉMON ZENITH · REG M-C</span>
                  </div>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}

        {/* ================================================================
            REDUCED MOTION (~0.35s clean fade straight to Menu)
           ================================================================ */}
        {stage === 'reduced' && (
          <div className="pc-reduced-stage">
            <ZenithLogo size={180} showText={false} />
            <div className="pc-reduced-title">POKÉMON ZENITH</div>
            <div className="pc-reduced-sub">
              {displayAvatar} {displayTrainer.toUpperCase()} · {displayTeamName.toUpperCase()} · {vgcRecord}
            </div>
          </div>
        )}
      </div>

      {/* Subtle Chamber Vignette */}
      <div className="pc-vignette" aria-hidden="true" />
    </motion.div>
  );
};
