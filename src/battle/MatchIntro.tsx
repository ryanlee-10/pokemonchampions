import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ActivePokemonState } from '../types/pokemon';
import { HELD_ITEMS, type HeldItem } from '../data/items';
import { TypeBadge } from '../intro/TypeRing';
import { TYPE_COLORS } from '../data/typeColors';
import { getSpriteUrls } from './types';
import '../styles/battleview.css';
import './MatchIntro.css';

export interface MatchIntroProps {
  myLeads: ActivePokemonState[];
  oppLeads: ActivePokemonState[];
  opponentName?: string;
  format: string;
  onComplete?: () => void;
}

type IntroPhase = 'loading' | 'impact' | 'shutter';

interface SpeedlineSpec {
  id: string;
  y: string;
  w: string;
  h: string;
  dur: string;
  delay: string;
  op: number;
}

interface SparkSpec {
  id: string;
  ang: string;
  dist: string;
  len: string;
  thick: string;
  sdelay: string;
  color: string;
}

const LOAD_DURATION_MS = 1620;
const SKIP_UNLOCK_MS = 400;
const IMPACT_DURATION_MS = 130;
const SHUTTER_DURATION_MS = 260;

const ITEM_BY_ID = new Map<string, HeldItem>(HELD_ITEMS.map((item) => [item.id, item]));

const LEFT_SPEEDLINES: readonly SpeedlineSpec[] = [
  { id: 'l1', y: '11%', w: '210px', h: '2px', dur: '0.88s', delay: '0.00s', op: 0.72 },
  { id: 'l2', y: '21%', w: '140px', h: '1.5px', dur: '0.72s', delay: '0.24s', op: 0.54 },
  { id: 'l3', y: '33%', w: '260px', h: '2.5px', dur: '0.96s', delay: '0.12s', op: 0.8 },
  { id: 'l4', y: '46%', w: '185px', h: '1.5px', dur: '0.78s', delay: '0.44s', op: 0.62 },
  { id: 'l5', y: '58%', w: '240px', h: '2px', dur: '0.84s', delay: '0.30s', op: 0.75 },
  { id: 'l6', y: '69%', w: '150px', h: '1.5px', dur: '0.74s', delay: '0.58s', op: 0.52 },
  { id: 'l7', y: '79%', w: '220px', h: '2px', dur: '0.92s', delay: '0.18s', op: 0.68 },
  { id: 'l8', y: '88%', w: '165px', h: '1.5px', dur: '0.80s', delay: '0.48s', op: 0.5 },
];

const RIGHT_SPEEDLINES: readonly SpeedlineSpec[] = [
  { id: 'r1', y: '14%', w: '195px', h: '2px', dur: '0.86s', delay: '0.08s', op: 0.72 },
  { id: 'r2', y: '25%', w: '245px', h: '2.5px', dur: '0.94s', delay: '0.28s', op: 0.78 },
  { id: 'r3', y: '37%', w: '150px', h: '1.5px', dur: '0.74s', delay: '0.16s', op: 0.56 },
  { id: 'r4', y: '49%', w: '230px', h: '2px', dur: '0.82s', delay: '0.40s', op: 0.74 },
  { id: 'r5', y: '61%', w: '170px', h: '1.5px', dur: '0.76s', delay: '0.22s', op: 0.58 },
  { id: 'r6', y: '72%', w: '255px', h: '2.5px', dur: '0.90s', delay: '0.52s', op: 0.76 },
  { id: 'r7', y: '82%', w: '160px', h: '1.5px', dur: '0.78s', delay: '0.34s', op: 0.54 },
  { id: 'r8', y: '91%', w: '205px', h: '2px', dur: '0.88s', delay: '0.10s', op: 0.64 },
];

const CLASH_SPARKS: readonly SparkSpec[] = [
  { id: 's1', ang: '-165deg', dist: '132px', len: '26px', thick: '3px', sdelay: '0.16s', color: '#38bdf8' },
  { id: 's2', ang: '-138deg', dist: '116px', len: '20px', thick: '2.5px', sdelay: '0.19s', color: '#ffffff' },
  { id: 's3', ang: '-112deg', dist: '128px', len: '24px', thick: '3px', sdelay: '0.17s', color: '#7dd3fc' },
  { id: 's4', ang: '-76deg', dist: '122px', len: '22px', thick: '2.5px', sdelay: '0.18s', color: '#ffffff' },
  { id: 's5', ang: '-44deg', dist: '138px', len: '28px', thick: '3px', sdelay: '0.16s', color: '#fb7185' },
  { id: 's6', ang: '-18deg', dist: '118px', len: '20px', thick: '2.5px', sdelay: '0.20s', color: '#fda4af' },
  { id: 's7', ang: '14deg', dist: '134px', len: '26px', thick: '3px', sdelay: '0.17s', color: '#f43f5e' },
  { id: 's8', ang: '42deg', dist: '124px', len: '22px', thick: '2.5px', sdelay: '0.19s', color: '#ffffff' },
  { id: 's9', ang: '72deg', dist: '130px', len: '24px', thick: '3px', sdelay: '0.18s', color: '#fb7185' },
  { id: 's10', ang: '104deg', dist: '120px', len: '20px', thick: '2.5px', sdelay: '0.21s', color: '#7dd3fc' },
  { id: 's11', ang: '134deg', dist: '140px', len: '28px', thick: '3px', sdelay: '0.16s', color: '#38bdf8' },
  { id: 's12', ang: '162deg', dist: '114px', len: '18px', thick: '2.5px', sdelay: '0.20s', color: '#ffffff' },
];

function resolveItemInfo(itemId?: string): { name: string; isMegaStone: boolean } | null {
  if (!itemId || itemId === 'none') return null;
  const known = ITEM_BY_ID.get(itemId);
  if (known) {
    return known.id === 'none' ? null : { name: known.name, isMegaStone: Boolean(known.isMegaStone) };
  }
  const formatted = itemId
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
  return { name: formatted, isMegaStone: false };
}

function getStatusCallout(progress: number): string {
  if (progress < 28) return 'LOCKING BATTLE LEADS...';
  if (progress < 60) return 'CHARGING ARENA FIELD...';
  if (progress < 92) return 'SYNCHRONIZING REGULATION M-C...';
  return 'BATTLE START!';
}

interface FighterCardProps {
  lead: ActivePokemonState;
  side: 'left' | 'right';
  slotIndex: number;
  isSingles: boolean;
}

const FighterCutInCard: React.FC<FighterCardProps> = ({ lead, side, slotIndex, isSingles }) => {
  const types = lead.activeTypes && lead.activeTypes.length > 0 ? lead.activeTypes : lead.species.types;
  const primaryType = types[0] || 'Normal';
  const secondaryType = types[1] || primaryType;
  const primaryColor = TYPE_COLORS[primaryType] || (side === 'left' ? '#38bdf8' : '#fb7185');
  const secondaryColor = TYPE_COLORS[secondaryType] || primaryColor;

  const spriteUrls = getSpriteUrls(lead.species.id);
  const displayName = lead.nickname || lead.species.name;
  const showSpeciesSub =
    Boolean(lead.nickname) &&
    lead.nickname.trim().toLowerCase() !== lead.species.name.trim().toLowerCase();
  const itemInfo = resolveItemInfo(lead.item);
  const slotLabel = isSingles ? 'LEAD' : `LEAD 0${slotIndex + 1}`;
  const delaySec = side === 'left' ? 0.08 + slotIndex * 0.12 : 0.12 + slotIndex * 0.12;

  const handleSpriteError = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    if (img.dataset.fallbackStage === 'done') return;
    if (!img.dataset.fallbackStage && lead.species.spriteUrl) {
      img.dataset.fallbackStage = 'species';
      img.src = lead.species.spriteUrl;
      return;
    }
    img.dataset.fallbackStage = 'done';
    img.src = spriteUrls.icon;
  };

  const infoBlock = (
    <div className="mi-card-info">
      <div className="mi-card-eyebrow">
        <span className="mi-slot-pill">{slotLabel}</span>
        <span className="mi-level-tag">LV.{lead.level || 50}</span>
      </div>
      <h3 className="mi-mon-name" title={displayName}>
        {displayName}
      </h3>
      {showSpeciesSub && <div className="mi-species-sub">{lead.species.name}</div>}
      <div className="mi-types-row">
        {types.map((t) => (
          <span
            key={t}
            className="mi-type-chip"
            style={{ ['--type-c' as string]: TYPE_COLORS[t] || '#94a3b8' }}
          >
            <TypeBadge type={t} size={isSingles ? 18 : 15} />
            <span>{t}</span>
          </span>
        ))}
      </div>
      {(lead.ability || itemInfo) && (
        <div className="mi-chips">
          {lead.ability && (
            <span className="mi-chip mi-chip-ability" title={`Ability: ${lead.ability}`}>
              <span className="mi-chip-k">ABL</span>
              <span className="mi-chip-v">{lead.ability}</span>
            </span>
          )}
          {itemInfo && (
            <span
              className={`mi-chip mi-chip-item ${itemInfo.isMegaStone ? 'is-mega' : ''}`}
              title={`Held Item: ${itemInfo.name}`}
            >
              <span className="mi-chip-k">{itemInfo.isMegaStone ? 'MEGA' : 'ITEM'}</span>
              <span className="mi-chip-v">{itemInfo.name}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );

  const spriteBlock = (
    <div className="mi-sprite-stage">
      <div className="mi-type-backlight" aria-hidden="true" />
      <div className="mi-sprite-ring" aria-hidden="true" />
      <img
        className="mi-sprite-img"
        src={spriteUrls.front}
        alt={displayName}
        onError={handleSpriteError}
      />
    </div>
  );

  return (
    <div
      className={`mi-card-slot ${side} mi-slot-${slotIndex}`}
      style={{ ['--delay' as string]: `${delaySec}s` }}
    >
      <div
        className={`mi-card ${side}`}
        style={{
          ['--tc' as string]: primaryColor,
          ['--tc2' as string]: secondaryColor,
          ['--delay' as string]: `${delaySec}s`,
        }}
      >
        <div className="mi-card-fx" aria-hidden="true" />
        <div className="mi-card-rail" aria-hidden="true" />
        <div className="mi-card-inner">
          {side === 'left' ? (
            <>
              {infoBlock}
              {spriteBlock}
            </>
          ) : (
            <>
              {spriteBlock}
              {infoBlock}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const MatchIntro: React.FC<MatchIntroProps> = ({
  myLeads,
  oppLeads,
  opponentName,
  format,
  onComplete,
}) => {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<IntroPhase>('loading');
  const [canSkip, setCanSkip] = useState(false);

  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const rafIdRef = useRef<number | null>(null);
  const impactTimerRef = useRef<number | null>(null);
  const shutterTimerRef = useRef<number | null>(null);
  const exitStartedRef = useRef(false);
  const completedRef = useRef(false);
  const startTimeRef = useRef<number>(0);

  // Background preload of animated Showdown sprites (front/back/icon) for all leads
  useEffect(() => {
    const allLeads = [...myLeads, ...oppLeads];
    allLeads.forEach((lead) => {
      if (!lead?.species?.id) return;
      const urls = getSpriteUrls(lead.species.id);
      const imgFront = new Image();
      imgFront.src = urls.front;
      const imgBack = new Image();
      imgBack.src = urls.back;
      const imgIcon = new Image();
      imgIcon.src = urls.icon;
    });
  }, [myLeads, oppLeads]);

  const beginExitSequence = useCallback((fastSkip: boolean) => {
    if (exitStartedRef.current) return;
    exitStartedRef.current = true;

    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    setProgress(100);
    setPhase('impact');

    const impactDelay = fastSkip ? 85 : IMPACT_DURATION_MS;
    const shutterDelay = fastSkip ? 220 : SHUTTER_DURATION_MS;

    impactTimerRef.current = window.setTimeout(() => {
      setPhase('shutter');
      shutterTimerRef.current = window.setTimeout(() => {
        if (completedRef.current) return;
        completedRef.current = true;
        onCompleteRef.current?.();
      }, shutterDelay);
    }, impactDelay);
  }, []);

  // Main ~2.0s loading progress timeline (rAF driven) + skip unlock after 400ms
  useEffect(() => {
    startTimeRef.current = performance.now();
    exitStartedRef.current = false;
    completedRef.current = false;

    let unlockedSkip = false;

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;

      if (!unlockedSkip && elapsed >= SKIP_UNLOCK_MS) {
        unlockedSkip = true;
        setCanSkip(true);
      }

      const rawRatio = Math.min(1, elapsed / LOAD_DURATION_MS);
      // Slight stadium acceleration curve that finishes crisply at 100%
      const easedRatio = rawRatio < 0.85 ? rawRatio * 1.04 : 0.884 + ((rawRatio - 0.85) / 0.15) * 0.116;
      const pct = Math.min(100, Math.round(easedRatio * 100));
      setProgress(pct);

      if (rawRatio >= 1) {
        beginExitSequence(false);
        return;
      }

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      if (impactTimerRef.current !== null) {
        window.clearTimeout(impactTimerRef.current);
      }
      if (shutterTimerRef.current !== null) {
        window.clearTimeout(shutterTimerRef.current);
      }
    };
  }, [beginExitSequence]);

  const handleSkip = useCallback(() => {
    if (!canSkip || exitStartedRef.current) return;
    beginExitSequence(true);
  }, [canSkip, beginExitSequence]);

  // Keyboard skip (Space / Enter) after 400ms
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ' && event.key !== 'Enter') return;
      if (performance.now() - startTimeRef.current < SKIP_UNLOCK_MS) return;
      event.preventDefault();
      beginExitSequence(true);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [beginExitSequence]);

  const myVisibleLeads = myLeads.slice(0, 2);
  const oppVisibleLeads = oppLeads.slice(0, 2);
  const isSingles = myVisibleLeads.length <= 1 && oppVisibleLeads.length <= 1;
  const oppDisplay = opponentName ? opponentName.toUpperCase() : 'CPU';
  const formatDisplay = format.toUpperCase();
  const statusText = getStatusCallout(progress);
  const isReady = progress >= 92;

  return (
    <div
      className={[
        'mi-root',
        isSingles ? 'mi-mode-singles' : 'mi-mode-doubles',
        `mi-phase-${phase}`,
        canSkip && phase === 'loading' ? 'is-skippable' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={handleSkip}
      role="status"
      aria-live="polite"
      aria-label={`Battle loading screen: Your leads versus ${oppDisplay} leads`}
    >
      {/* Solid dark base drops out when split shutters open */}
      <div className="mi-backdrop-base" aria-hidden="true" />

      {/* Left Cobalt / Cyan Diagonal Arena Half */}
      <div className="mi-arena-half mi-arena-left" aria-hidden="true">
        <div className="mi-arena-texture" />
        <div className="mi-spotlight mi-spotlight-left" />
        <div className="mi-watermark mi-watermark-left">YOUR SQUAD</div>
        <div className="mi-floor-wrap">
          <div className="mi-floor-grid mi-floor-left" />
        </div>
        <div className="mi-speedlines">
          {LEFT_SPEEDLINES.map((line) => (
            <span
              key={line.id}
              className="mi-speedline mi-speedline-left"
              style={{
                ['--y' as string]: line.y,
                ['--w' as string]: line.w,
                ['--h' as string]: line.h,
                ['--dur' as string]: line.dur,
                ['--delay' as string]: line.delay,
                ['--op' as string]: line.op,
              }}
            />
          ))}
        </div>
      </div>

      {/* Right Crimson / Magenta Diagonal Arena Half */}
      <div className="mi-arena-half mi-arena-right" aria-hidden="true">
        <div className="mi-arena-texture" />
        <div className="mi-spotlight mi-spotlight-right" />
        <div className="mi-watermark mi-watermark-right">VERSUS</div>
        <div className="mi-floor-wrap">
          <div className="mi-floor-grid mi-floor-right" />
        </div>
        <div className="mi-speedlines">
          {RIGHT_SPEEDLINES.map((line) => (
            <span
              key={line.id}
              className="mi-speedline mi-speedline-right"
              style={{
                ['--y' as string]: line.y,
                ['--w' as string]: line.w,
                ['--h' as string]: line.h,
                ['--dur' as string]: line.dur,
                ['--delay' as string]: line.delay,
                ['--op' as string]: line.op,
              }}
            />
          ))}
        </div>
      </div>

      {/* Exact-Aligned Diagonal Plasma Slash Divider */}
      <svg
        className="mi-slash-svg"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mi-slash-grad" x1="56%" y1="0%" x2="44%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="48%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#fb7185" />
          </linearGradient>
          <linearGradient id="mi-slash-aura" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <line
          x1="560"
          y1="-15"
          x2="440"
          y2="1015"
          stroke="url(#mi-slash-aura)"
          strokeWidth="22"
          strokeOpacity="0.34"
          className="mi-slash-beam-draw"
        />
        <line
          x1="560"
          y1="-15"
          x2="440"
          y2="1015"
          stroke="url(#mi-slash-grad)"
          strokeWidth="7"
          strokeOpacity="0.88"
          className="mi-slash-beam-draw"
        />
        <line
          x1="560"
          y1="-15"
          x2="440"
          y2="1015"
          stroke="#ffffff"
          strokeWidth="2.8"
          className="mi-slash-beam-draw"
        />
        <line
          x1="560"
          y1="-15"
          x2="440"
          y2="1015"
          stroke="#ffffff"
          strokeWidth="5"
          strokeOpacity="0.95"
          className="mi-slash-pulse"
        />
        <line
          x1="548"
          y1="-15"
          x2="428"
          y2="1015"
          stroke="#38bdf8"
          strokeWidth="1.2"
          strokeOpacity="0.55"
        />
        <line
          x1="572"
          y1="-15"
          x2="452"
          y2="1015"
          stroke="#fb7185"
          strokeWidth="1.2"
          strokeOpacity="0.55"
        />
      </svg>

      {/* Top & Bottom Neon Shutter Edge Bars */}
      <div className="mi-shutter-bar mi-shutter-bar-top" aria-hidden="true" />
      <div className="mi-shutter-bar mi-shutter-bar-bottom" aria-hidden="true" />

      {/* Top Broadcast Ticker Header */}
      <header className="mi-topbar">
        <div className="mi-telemetry" aria-hidden="true">
          <span className="mi-telemetry-dot cyan" />
          <span>STADIUM LINK // ONLINE</span>
        </div>

        <div className="mi-ticker-wrap">
          <div className="mi-ticker-wing left" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="mi-ticker-pill">
            <div className="mi-ticker-inner">
              <span className="mi-ticker-live" aria-hidden="true" />
              <span>CHAMPIONS STADIUM · REG M-C · {formatDisplay}</span>
            </div>
          </div>
          <div className="mi-ticker-wing right" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="mi-telemetry" aria-hidden="true">
          <span>MATCH LOCK // ACTIVE</span>
          <span className="mi-telemetry-dot crimson" />
        </div>
      </header>

      {/* Center Fighter Cut-In Face-Off Stage */}
      <main className="mi-stage">
        {/* Left Side: Player Leads */}
        <section className="mi-side mi-side-left" aria-label="Your leads">
          <div className="mi-side-header left">
            <span className="mi-faction-kicker">YOUR SQUAD</span>
            <div className="mi-faction-banner">
              <span className="mi-faction-label">YOUR LEADS</span>
            </div>
          </div>
          <div className="mi-cards left">
            {myVisibleLeads.map((lead, idx) => (
              <FighterCutInCard
                key={lead.instanceId}
                lead={lead}
                side="left"
                slotIndex={idx}
                isSingles={isSingles}
              />
            ))}
          </div>
        </section>

        {/* Center Explosive VS Crest & Dual-Ring Pokéball Reticle */}
        <div className="mi-vs-stage" aria-hidden="true">
          <div className="mi-shockwave mi-shockwave-1" />
          <div className="mi-shockwave mi-shockwave-2" />

          <div className="mi-sparks">
            {CLASH_SPARKS.map((spark) => (
              <span
                key={spark.id}
                className="mi-spark"
                style={{
                  ['--ang' as string]: spark.ang,
                  ['--dist' as string]: spark.dist,
                  ['--len' as string]: spark.len,
                  ['--thick' as string]: spark.thick,
                  ['--sdelay' as string]: spark.sdelay,
                  ['--color' as string]: spark.color,
                }}
              />
            ))}
          </div>

          <svg className="mi-reticle-svg" viewBox="0 0 180 180">
            <defs>
              <clipPath id="mi-ball-clip">
                <circle cx="90" cy="90" r="48" />
              </clipPath>
              <linearGradient id="mi-ring-split" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#fb7185" />
              </linearGradient>
              <linearGradient id="mi-ball-top" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="48%" stopColor="#312e81" />
                <stop offset="100%" stopColor="#be123c" />
              </linearGradient>
              <linearGradient id="mi-ball-bot" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#050814" />
              </linearGradient>
            </defs>

            {/* Outer Tactical Targeting Ring (CW) */}
            <g className="mi-ring-cw">
              <circle
                cx="90"
                cy="90"
                r="82"
                fill="none"
                stroke="url(#mi-ring-split)"
                strokeWidth="2.5"
                strokeDasharray="38 14 10 14 48 16"
                strokeOpacity="0.88"
              />
              <circle
                cx="90"
                cy="90"
                r="74"
                fill="none"
                stroke="rgba(255, 255, 255, 0.25)"
                strokeWidth="1"
                strokeDasharray="3 9"
              />
              {/* Cardinal reticle ticks */}
              <line x1="90" y1="2" x2="90" y2="14" stroke="#38bdf8" strokeWidth="2.5" />
              <line x1="90" y1="166" x2="90" y2="178" stroke="#fb7185" strokeWidth="2.5" />
              <line x1="2" y1="90" x2="14" y2="90" stroke="#38bdf8" strokeWidth="2.5" />
              <line x1="166" y1="90" x2="178" y2="90" stroke="#fb7185" strokeWidth="2.5" />
            </g>

            {/* Inner Lock-On Reticle Ring (CCW) */}
            <g className="mi-ring-ccw">
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2"
                strokeDasharray="24 18 8 18"
                strokeOpacity="0.72"
              />
              <circle
                cx="90"
                cy="90"
                r="58"
                fill="none"
                stroke="#fb7185"
                strokeWidth="1.5"
                strokeDasharray="16 26"
                strokeOpacity="0.65"
              />
            </g>

            {/* Metallic Pokéball Core */}
            <g className="mi-pokeball-core">
              <g clipPath="url(#mi-ball-clip)">
                <rect x="40" y="40" width="100" height="50" fill="url(#mi-ball-top)" />
                <rect x="40" y="90" width="100" height="50" fill="url(#mi-ball-bot)" />
                <rect x="40" y="85" width="100" height="10" fill="#04050d" />
                <ellipse cx="90" cy="56" rx="26" ry="9" fill="rgba(255, 255, 255, 0.2)" />
              </g>
              <circle
                cx="90"
                cy="90"
                r="48"
                fill="none"
                stroke="url(#mi-ring-split)"
                strokeWidth="3"
              />
              <circle cx="90" cy="90" r="15" fill="#04050d" stroke="url(#mi-ring-split)" strokeWidth="2.5" />
              <circle cx="90" cy="90" r="7.5" fill="#e0f2fe" />
            </g>
          </svg>

          <div className="mi-vs-emblem">
            <span className="mi-vs-text">VS</span>
          </div>
        </div>

        {/* Right Side: Opponent Leads */}
        <section className="mi-side mi-side-right" aria-label={`${oppDisplay} leads`}>
          <div className="mi-side-header right">
            <span className="mi-faction-kicker">OPPONENT</span>
            <div className="mi-faction-banner">
              <span className="mi-faction-label">{oppDisplay} LEADS</span>
            </div>
          </div>
          <div className="mi-cards right">
            {oppVisibleLeads.map((lead, idx) => (
              <FighterCutInCard
                key={lead.instanceId}
                lead={lead}
                side="right"
                slotIndex={idx}
                isSingles={isSingles}
              />
            ))}
          </div>
        </section>
      </main>

      {/* Bottom Cyber-Stadium Tactical Load Gauge */}
      <footer className="mi-footer">
        <div className="mi-status-row">
          <div className={`mi-status-callout ${isReady ? 'is-ready' : ''}`}>
            <span className="mi-status-chevron" aria-hidden="true" />
            <span>{statusText}</span>
          </div>
          <b className="mi-status-pct">{String(progress).padStart(2, '0')}%</b>
        </div>

        <div className="mi-gauge-frame" aria-hidden="true">
          <div className="mi-gauge-track">
            <div className="mi-gauge-fill" style={{ width: `${progress}%` }}>
              <div className="mi-gauge-sweep" />
            </div>
            <div className="mi-gauge-segments" />
          </div>
        </div>

        <div className={`mi-skip-hint ${canSkip && phase === 'loading' ? 'is-visible' : ''}`}>
          CLICK OR PRESS SPACE TO SKIP
        </div>
      </footer>

      {/* Brief Plasma Impact Flash at 100% */}
      <div className="mi-impact-flash" aria-hidden="true" />
    </div>
  );
};

export const BattleLoadingScreen = MatchIntro;
