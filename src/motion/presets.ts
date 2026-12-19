import type { Transition, Variants } from 'motion/react';

export const GLIDE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const PUNCH_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Tier 1 — Micro (120–160ms): snappy button hover, press & micro-toggles */
export const MICRO_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 36,
  mass: 0.65,
};

/** Tier 2 — Structural (200–260ms): layoutId sliding pills & tab indicators */
export const SNAP_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.8,
};

/** Tier 2 — Structural: cards, slide-over drawers & speed-strip reflows */
export const BROADCAST_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.85,
};

/** Tier 3 — Signature: KO badges, effectiveness pops & lock-in stamps */
export const PUNCH_SPRING = {
  type: 'spring' as const,
  stiffness: 540,
  damping: 28,
  mass: 0.7,
};

export const GLIDE_TRANSITION: Transition = {
  duration: 0.21,
  ease: GLIDE_EASE,
};

export const INSTANT_TRANSITION: Transition = {
  duration: 0.01,
};

export const STAGE_CONTAINER: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
      delayChildren: 0.015,
    },
  },
};

export const STAGE_ITEM: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.24,
      ease: GLIDE_EASE,
    },
  },
};

export const STAGGER_FAST: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.03,
      delayChildren: 0.01,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: GLIDE_EASE,
    },
  },
};

export const MODAL_BACKDROP: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { duration: 0.18, ease: GLIDE_EASE },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.14, ease: GLIDE_EASE },
  },
};

export const MODAL_PANEL: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 8 },
  show: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SNAP_SPRING,
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 6,
    transition: { duration: 0.14, ease: GLIDE_EASE },
  },
};

export const DRAWER_PANEL: Variants = {
  hidden: { x: '100%', opacity: 0.6 },
  show: {
    x: 0,
    opacity: 1,
    transition: BROADCAST_SPRING,
  },
  exit: {
    x: '100%',
    opacity: 0.6,
    transition: { duration: 0.18, ease: GLIDE_EASE },
  },
};

export const PHASE_WIPE: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: GLIDE_EASE },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.16, ease: GLIDE_EASE },
  },
};
