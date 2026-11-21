import React from 'react';
import { useReducedMotion } from 'motion/react';
import { useAppStore } from '../app/store';

export interface TargetCoord {
  x: number;
  y: number;
}

export interface ProjectileState {
  phase:
    | 'charge'
    | 'flight'
    | 'impact'
    | 'mega'
    | 'switch'
    | 'heal'
    | 'field'
    | 'shield-block'
    | 'sub-hit'
    | 'sub-shatter';
  direction: 'to-opp' | 'to-my';
  moveId?: string;
  moveType: string;
  moveName: string;
  category?: 'Physical' | 'Special' | 'Status';
  isContact?: boolean;
  /** Optional field surge flavor (rain | sun | sand | snow | electric | grassy | psychic | misty). */
  fieldKind?: string;
  /** Attacker centre, in % of the arena. */
  startX?: number;
  startY?: number;
  /** Primary target centre (legacy fallback). */
  endX?: number;
  endY?: number;
  /** All hit target centres, in % of the arena. */
  targets?: TargetCoord[];
}

const TYPE_VFX_COLORS: Record<string, { primary: string; glow: string; secondary: string }> = {
  Fire: { primary: '#ff4d00', glow: '#ff9a1f', secondary: '#fff1a8' },
  Water: { primary: '#1e88ff', glow: '#5cc8ff', secondary: '#e3f6ff' },
  Electric: { primary: '#ffd000', glow: '#fff36b', secondary: '#ffffff' },
  Grass: { primary: '#2fbf4a', glow: '#8cf06a', secondary: '#e8ffd9' },
  Ice: { primary: '#38d6f0', glow: '#a8f3ff', secondary: '#ffffff' },
  Fighting: { primary: '#e0402c', glow: '#ff9566', secondary: '#fff0d6' },
  Poison: { primary: '#a33ee0', glow: '#d88bff', secondary: '#f6e6ff' },
  Ground: { primary: '#c98a3a', glow: '#e9bd6c', secondary: '#fff1d2' },
  Flying: { primary: '#7fa8ff', glow: '#c9dcff', secondary: '#ffffff' },
  Psychic: { primary: '#ff4f9a', glow: '#ff9cc9', secondary: '#fff0f7' },
  Bug: { primary: '#8fbf1a', glow: '#cdf060', secondary: '#f6ffd9' },
  Rock: { primary: '#a8873e', glow: '#d6bb72', secondary: '#fff4d6' },
  Ghost: { primary: '#6a3fc4', glow: '#a77bff', secondary: '#e8ddff' },
  Dragon: { primary: '#5b4cff', glow: '#9a8cff', secondary: '#e6e2ff' },
  Steel: { primary: '#8fa3b8', glow: '#d3dee9', secondary: '#ffffff' },
  Dark: { primary: '#4e3b6b', glow: '#9370cc', secondary: '#e3d8f2' },
  Fairy: { primary: '#ff7fc8', glow: '#ffc0e4', secondary: '#ffffff' },
  Normal: { primary: '#c9c4b0', glow: '#ffffff', secondary: '#ffffff' },
};

const SHIELD_MOVES = new Set(['protect', 'detect', 'spiky_shield', 'kings_shield', 'wide_guard', 'quick_guard']);
const WALL_MOVES = new Set(['reflect', 'light_screen', 'aurora_veil']);
const METEOR_MOVES = new Set(['draco_meteor', 'rock_slide', 'head_smash', 'stone_edge', 'stone_axe']);
const QUAKE_MOVES = new Set(['earthquake', 'high_horsepower', 'stomping_tantrum', 'fissure', 'earth_power']);
const SONIC_MOVES = new Set(['hyper_voice', 'boomburst', 'overdrive', 'snarl', 'sparkling_aria', 'bug_buzz', 'perish_song']);
const MULTI_STRIKE_MOVES = new Set([
  'close_combat', 'sacred_sword', 'night_slash', 'kowtow_cleave', 'shadow_claw',
  'bitter_blade', 'glaive_rush', 'population_bomb', 'dual_wingbeat', 'triple_axel',
  'dragon_darts', 'scale_shot', 'psycho_cut', 'leaf_blade', 'x_scissor',
  'bullet_seed', 'icicle_spear', 'water_shuriken', 'rock_blast', 'pin_missile',
  'dual_chop', 'twin_beam'
]);
const TARGETED_STATUS_MOVES = new Set([
  'will_o_wisp', 'thunder_wave', 'toxic', 'sleep_powder', 'spore',
  'hypnosis', 'yawn', 'taunt', 'encore', 'disable', 'strength_sap', 'parting_shot'
]);
const SWORD_BUFF_MOVES = new Set(['swords_dance', 'sacred_sword', 'secret_sword', 'bitter_blade']);
const AURA_BUFF_MOVES = new Set([
  'dragon_dance', 'quiver_dance', 'calm_mind', 'nasty_plot', 'bulk_up',
  'shell_smash', 'belly_drum', 'coil', 'agility', 'iron_defense', 'amnesia',
  'work_up', 'victory_dance', 'clangorous_soul'
]);
const PRIORITY_MOVES = new Set([
  'extreme_speed', 'fake_out', 'quick_attack', 'mach_punch', 'bullet_punch',
  'aqua_jet', 'sucker_punch', 'shadow_sneak', 'ice_shard', 'first_impression',
  'grassy_glide', 'accelerock', 'vacuum_wave', 'jet_punch', 'thunderclap'
]);

/** What travels across the field for ranged/non-contact moves. */
const FLIGHT_KIND: Record<string, 'orb' | 'beam' | 'shards' | 'bolt' | 'drop' | 'ripple' | 'none'> = {
  Fire: 'orb', Ghost: 'orb', Poison: 'orb', Fairy: 'orb', Dark: 'orb', Normal: 'orb', Fighting: 'orb', Bug: 'shards',
  Water: 'beam', Dragon: 'beam', Ice: 'shards', Grass: 'shards', Flying: 'shards', Steel: 'shards',
  Electric: 'bolt', Rock: 'drop', Ground: 'none', Psychic: 'ripple',
};

/** What happens on the target. */
const IMPACT_KIND: Record<string, string> = {
  Fire: 'flame', Water: 'splash', Electric: 'spark', Grass: 'leaves', Ice: 'crystal', Fighting: 'strike',
  Poison: 'bubbles', Ground: 'quake', Flying: 'slash', Psychic: 'ripple', Bug: 'slash', Rock: 'quake',
  Ghost: 'wisp', Dragon: 'burst', Steel: 'slash', Dark: 'slash', Fairy: 'sparkle', Normal: 'strike',
};

const N = (n: number) => Array.from({ length: n }, (_, i) => i);

function getVector(sx: number, sy: number, ex: number, ey: number) {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1600;
  const h = typeof window !== 'undefined' ? window.innerHeight : 900;
  const dx = ((ex - sx) / 100) * w;
  const dy = ((ey - sy) / 100) * h;
  return { angle: Math.atan2(dy, dx) * (180 / Math.PI), len: Math.hypot(dx, dy) };
}

export const BattleProjectile: React.FC<{ state: ProjectileState }> = ({ state }) => {
  const storeReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = storeReducedMotion || Boolean(systemReducedMotion);

  const { phase, direction, moveId = '', moveType, moveName, category, isContact } = state;
  const theme = TYPE_VFX_COLORS[moveType] || TYPE_VFX_COLORS.Normal;
  const toOpp = direction === 'to-opp';

  const sx = state.startX ?? (toOpp ? 36 : 63);
  const sy = state.startY ?? (toOpp ? 72 : 38);
  const targetList: TargetCoord[] = state.targets && state.targets.length > 0
    ? state.targets
    : [{ x: state.endX ?? (toOpp ? 63 : 36), y: state.endY ?? (toOpp ? 38 : 72) }];

  const isStatus = category === 'Status';
  const contactMove = isContact ?? (category === 'Physical');

  const isShield = SHIELD_MOVES.has(moveId);
  const isWall = WALL_MOVES.has(moveId);
  const isTrickRoom = moveId === 'trick_room';
  const isTailwind = moveId === 'tailwind';
  const isMeteor = METEOR_MOVES.has(moveId);
  const isQuake = QUAKE_MOVES.has(moveId);
  const isSonic = SONIC_MOVES.has(moveId);
  const isCoins = moveId === 'make_it_rain';
  const isMultiStrike = MULTI_STRIKE_MOVES.has(moveId);
  const isTargetedStatus = TARGETED_STATUS_MOVES.has(moveId);
  const isSwordBuff = SWORD_BUFF_MOVES.has(moveId) && isStatus;
  const isAuraBuff = AURA_BUFF_MOVES.has(moveId);
  const isPriority = PRIORITY_MOVES.has(moveId);

  const baseVars = {
    ['--c1' as string]: theme.primary,
    ['--c2' as string]: theme.glow,
    ['--c3' as string]: theme.secondary,
    ['--sx' as string]: `${sx}%`,
    ['--sy' as string]: `${sy}%`,
  } as React.CSSProperties;

  const reducedCls = reducedMotion ? 'mv-reduced' : '';

  // Protect / Wide Guard Hexagonal Shield Deflection Ripple
  if (phase === 'shield-block') {
    const isWide = moveId === 'wide_guard';
    return (
      <div className={`mv-layer mv-block-layer ${reducedCls}`} style={baseVars} aria-hidden>
        <div
          className={`mv-block-ripple ${isWide ? 'wide' : ''}`}
          style={{ left: `${sx}%`, top: `${sy}%` }}
        >
          <svg className="mv-block-hex-svg" viewBox="0 0 180 180" aria-hidden>
            <polygon
              className="mv-block-hex-outer"
              points="90,10 160,50 160,130 90,170 20,130 20,50"
            />
            <polygon
              className="mv-block-hex-inner"
              points="90,28 144,59 144,121 90,152 36,121 36,59"
            />
          </svg>
          {!reducedMotion && (
            <>
              <div className="mv-block-wave" />
              {N(6).map((i) => (
                <span
                  key={i}
                  className="mv-block-spark"
                  style={{ ['--a' as string]: `${i * 60 + 15}deg`, animationDelay: `${i * 0.025}s` }}
                />
              ))}
            </>
          )}
          <div className="mv-block-label">{moveName || (isWide ? 'WIDE GUARD!' : 'PROTECTED!')}</div>
        </div>
      </div>
    );
  }

  // Substitute Doll Hit / Shatter Cue
  if (phase === 'sub-hit' || phase === 'sub-shatter') {
    const shattered = phase === 'sub-shatter';
    return (
      <div className={`mv-layer mv-sub-layer ${reducedCls}`} style={baseVars} aria-hidden>
        <div
          className={`mv-sub-fx ${shattered ? 'shatter' : 'hit'}`}
          style={{ left: `${sx}%`, top: `${sy}%` }}
        >
          <div className="mv-sub-ring" />
          <div className="mv-sub-flash" />
          {!reducedMotion &&
            N(shattered ? 10 : 5).map((i) => (
              <span
                key={i}
                className={shattered ? 'mv-sub-shard' : 'mv-sub-puff'}
                style={{
                  ['--a' as string]: `${i * (360 / (shattered ? 10 : 5))}deg`,
                  animationDelay: `${(i % 3) * 0.03}s`,
                }}
              />
            ))}
          <div className={`mv-sub-label ${shattered ? 'shatter' : ''}`}>
            {moveName || (shattered ? 'SUB SHATTERED!' : 'SUB BLOCKED!')}
          </div>
        </div>
      </div>
    );
  }

  // Mega Evolution Transformation Burst
  if (phase === 'mega') {
    return (
      <div className={`mv-layer mv-mega-layer ${reducedCls}`} style={baseVars} aria-hidden>
        <div className="mv-mega-burst" style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-mega-helix" />
          <div className="mv-mega-flash" />
          {N(12).map((i) => (
            <span key={i} className="mv-mega-ray" style={{ ['--a' as string]: `${i * 30}deg`, animationDelay: `${i * 0.02}s` }} />
          ))}
          <div className="mv-mega-label">MEGA EVOLUTION</div>
        </div>
      </div>
    );
  }

  // Pokéball Send-Out / Switch-In Flash
  if (phase === 'switch') {
    return (
      <div className="mv-layer mv-switch-layer" style={baseVars} aria-hidden>
        <div className="mv-sendout" style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-sendout-ball" />
          <div className="mv-sendout-beam" />
          <div className="mv-sendout-ring" />
          {N(8).map((i) => (
            <span key={i} className="mv-sendout-spark" style={{ ['--a' as string]: `${i * 45}deg` }} />
          ))}
        </div>
      </div>
    );
  }

  // HP Healing Burst (Hospitality, Regenerator, Drain, Recover, Leftovers, Wish)
  if (phase === 'heal') {
    return (
      <div className="mv-layer mv-heal-layer" style={baseVars} aria-hidden>
        <div className="mv-heal-burst" style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-heal-ring" />
          <div className="mv-heal-glow" />
          {N(10).map((i) => (
            <span
              key={i}
              className="mv-heal-orb"
              style={{
                left: `${(i - 4.5) * 14}px`,
                animationDelay: `${(i % 4) * 0.06}s`,
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  // Weather / Terrain Activation Surge
  if (phase === 'field') {
    const fk = state.fieldKind || 'rain';
    return (
      <div className={`mv-layer mv-field-surge f-${fk}`} aria-hidden>
        <div className="mv-field-wash" />
        <div className="mv-field-horizon" />
        <div className="mv-field-label">{moveName}</div>
      </div>
    );
  }

  // Determine flight style (contact moves now get a high-energy rush streak + elemental travel)
  let flight: string = contactMove ? 'rush' : (FLIGHT_KIND[moveType] || 'orb');
  if (isMeteor) flight = 'meteor';
  else if (isSonic) flight = 'sonic';
  else if (isCoins) flight = 'coins';
  else if (isQuake) flight = 'quake-wave';
  else if (isTargetedStatus) flight = moveId === 'thunder_wave' ? 'bolt' : 'orb';
  else if (isStatus) flight = 'none';

  const impact = isQuake ? 'quake' : isMultiStrike ? 'slash' : (IMPACT_KIND[moveType] || 'burst');

  return (
    <div className={`mv-layer mv-${moveType.toLowerCase()} ${reducedCls}`} style={baseVars} aria-hidden>
      {/* Signature Status Overlays (Protect, Trick Room, Tailwind, Screens) */}
      {phase === 'charge' && isShield && (
        <div className="mv-shield-dome" style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-shield-hex" />
          <div className="mv-name mv-name-inline">{moveName}</div>
        </div>
      )}

      {phase === 'charge' && isTrickRoom && (
        <div className="mv-trick-room">
          <div className="mv-tr-grid" />
          <div className="mv-tr-ring" />
        </div>
      )}

      {phase === 'charge' && isTailwind && (
        <div className={`mv-tailwind ${toOpp ? 'my-side' : 'opp-side'}`}>
          {N(6).map((i) => (
            <span key={i} className="mv-wind-ribbon" style={{ top: `${(toOpp ? 58 : 26) + i * 5}%`, animationDelay: `${i * 0.06}s` }} />
          ))}
        </div>
      )}

      {phase === 'charge' && isWall && (
        <div className={`mv-wall ${toOpp ? 'my-side' : 'opp-side'}`} style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-wall-pane" />
        </div>
      )}

      {/* Priority Move Speedlines */}
      {phase === 'charge' && isPriority && (
        <div className="mv-speedlines" style={{ left: `${sx}%`, top: `${sy}%` }}>
          {N(6).map((i) => (
            <span key={i} className="mv-speedline" style={{ top: `${(i - 2.5) * 20}px`, animationDelay: `${i * 0.02}s` }} />
          ))}
        </div>
      )}

      {/* Self-Buff Signatures (Swords Dance Blades / Setup Aura Rings) */}
      {phase === 'charge' && isSwordBuff && (
        <div className="mv-swords-dance" style={{ left: `${sx}%`, top: `${sy}%` }}>
          {N(6).map((i) => (
            <span key={i} className="mv-sword-blade" style={{ ['--a' as string]: `${i * 60}deg`, animationDelay: `${i * 0.03}s` }} />
          ))}
        </div>
      )}

      {phase === 'charge' && isAuraBuff && (
        <div className="mv-setup-aura" style={{ left: `${sx}%`, top: `${sy}%` }}>
          {N(3).map((i) => (
            <span key={i} className="mv-setup-ring" style={{ animationDelay: `${i * 0.11}s` }} />
          ))}
        </div>
      )}

      {/* Standard Charge aura on user */}
      {phase === 'charge' && !isShield && !isTrickRoom && (
        <div className={`mv-charge ${isStatus ? 'status' : ''}`} style={{ left: `${sx}%`, top: `${sy}%` }}>
          <div className="mv-charge-ring" />
          <div className="mv-charge-glow" />
          {N(isStatus ? 10 : 7).map((i) => (
            <span key={i} className="mv-charge-mote" style={{ ['--a' as string]: `${i * (360 / (isStatus ? 10 : 7))}deg`, animationDelay: `${i * 0.025}s` }} />
          ))}
        </div>
      )}

      {/* Flight across every active target */}
      {phase === 'flight' && targetList.map((tgt, tIdx) => {
        const geo = getVector(sx, sy, tgt.x, tgt.y);
        const tVars = {
          ...baseVars,
          ['--ex' as string]: `${tgt.x}%`,
          ['--ey' as string]: `${tgt.y}%`,
          ['--ang' as string]: `${geo.angle}deg`,
          ['--len' as string]: `${geo.len}px`,
        } as React.CSSProperties;

        return (
          <React.Fragment key={`flt-${tIdx}`}>
            {(flight === 'orb' || flight === 'rush') && (
              <div className="mv-orb" style={tVars}>
                <div className="mv-orb-trail" />
                <div className="mv-orb-core" />
              </div>
            )}
            {(flight === 'beam' || flight === 'rush') && (
              <div className="mv-beam" style={{ ...tVars, left: `${sx}%`, top: `${sy}%` }}>
                <div className="mv-beam-outer" />
                <div className="mv-beam-inner" />
              </div>
            )}
            {flight === 'shards' && N(5).map((i) => (
              <div key={i} className={`mv-shard s-${moveType.toLowerCase()}`} style={{ ...tVars, animationDelay: `${i * 0.04}s`, ['--off' as string]: `${(i - 2) * 14}px` }} />
            ))}
            {(flight === 'bolt' || (flight === 'rush' && moveType === 'Electric')) && (
              <svg className="mv-bolt" style={{ ...tVars, left: `${tgt.x}%`, top: `${tgt.y}%` }} viewBox="0 0 60 300" preserveAspectRatio="none">
                <polyline points="30,0 18,70 40,110 14,180 38,215 22,300" />
                <polyline className="core" points="30,0 18,70 40,110 14,180 38,215 22,300" />
              </svg>
            )}
            {(flight === 'drop' || flight === 'meteor') && N(flight === 'meteor' ? 4 : 3).map((i) => (
              <div
                key={i}
                className={flight === 'meteor' && moveType === 'Dragon' ? 'mv-meteor' : 'mv-rock'}
                style={{ ...tVars, left: `calc(${tgt.x}% + ${(i - 1.5) * 34}px)`, top: `${tgt.y}%`, animationDelay: `${i * 0.055}s` }}
              />
            ))}
            {flight === 'ripple' && N(3).map((i) => (
              <div key={i} className="mv-ripple-travel" style={{ ...tVars, animationDelay: `${i * 0.075}s` }} />
            ))}
            {flight === 'sonic' && N(4).map((i) => (
              <div key={i} className="mv-sonic-wave" style={{ ...tVars, animationDelay: `${i * 0.06}s` }} />
            ))}
            {flight === 'coins' && N(9).map((i) => (
              <div
                key={i}
                className="mv-coin"
                style={{ ...tVars, left: `calc(${tgt.x}% + ${(i - 4) * 16}px)`, top: `${tgt.y}%`, animationDelay: `${i * 0.035}s` }}
              />
            ))}
            {flight === 'quake-wave' && (
              <div className="mv-quake-wave" style={{ ...tVars, left: `${tgt.x}%`, top: `calc(${tgt.y}% + 36px)` }} />
            )}
          </React.Fragment>
        );
      })}

      {/* Impact across every target */}
      {phase === 'impact' && targetList.map((tgt, tIdx) => (
        <div key={`imp-${tIdx}`} className={`mv-impact i-${impact} ${isMultiStrike ? 'is-multistrike' : ''}`} style={{ left: `${tgt.x}%`, top: `${tgt.y}%` }}>
          <div className="mv-flash" />
          <div className="mv-ring" />
          {impact === 'flame' && N(8).map((i) => <span key={i} className="mv-flame" style={{ ['--a' as string]: `${-70 + i * 20}deg`, animationDelay: `${i * 0.02}s` }} />)}
          {impact === 'splash' && N(10).map((i) => <span key={i} className="mv-droplet" style={{ ['--a' as string]: `${-80 + i * 18}deg` }} />)}
          {impact === 'spark' && N(10).map((i) => <span key={i} className="mv-spark" style={{ ['--a' as string]: `${i * 36}deg` }} />)}
          {impact === 'leaves' && N(8).map((i) => <span key={i} className="mv-leaf" style={{ ['--a' as string]: `${i * 45 + 10}deg` }} />)}
          {impact === 'crystal' && N(8).map((i) => <span key={i} className="mv-crystal" style={{ ['--a' as string]: `${i * 45}deg` }} />)}
          {impact === 'strike' && N(8).map((i) => <span key={i} className="mv-ray" style={{ ['--a' as string]: `${i * 45 + 22}deg` }} />)}
          {impact === 'bubbles' && N(9).map((i) => <span key={i} className="mv-bubble" style={{ ['--a' as string]: `${i * 40}deg`, ['--d' as string]: `${40 + (i % 3) * 18}px` }} />)}
          {impact === 'quake' && (
            <>
              <span className="mv-fissure" />
              {N(8).map((i) => <span key={i} className="mv-debris" style={{ ['--x' as string]: `${(i - 3.5) * 22}px`, animationDelay: `${(i % 3) * 0.03}s` }} />)}
            </>
          )}
          {impact === 'slash' && N(isMultiStrike ? 5 : 3).map((i) => (
            <span key={i} className="mv-slash" style={{ ['--a' as string]: `${-50 + i * 26}deg`, animationDelay: `${i * 0.045}s` }} />
          ))}
          {impact === 'ripple' && N(3).map((i) => <span key={i} className="mv-pring" style={{ animationDelay: `${i * 0.08}s` }} />)}
          {impact === 'wisp' && N(6).map((i) => <span key={i} className="mv-wisp" style={{ ['--a' as string]: `${i * 60}deg` }} />)}
          {impact === 'sparkle' && N(8).map((i) => <span key={i} className="mv-star" style={{ ['--a' as string]: `${i * 45}deg` }} />)}
          {impact === 'burst' && N(10).map((i) => <span key={i} className="mv-spark" style={{ ['--a' as string]: `${i * 36}deg` }} />)}
          {tIdx === 0 && <div className="mv-name">{moveName}</div>}
        </div>
      ))}
    </div>
  );
};
