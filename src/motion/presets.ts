import type { Transition, Variants } from 'motion/react';

export const SNAP_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.8,
};

export const GLIDE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const GLIDE_TRANSITION: Transition = {
  duration: 0.22,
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
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const STAGE_ITEM: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.985 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.26,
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
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  show: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SNAP_SPRING,
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: 6,
    transition: { duration: 0.15, ease: GLIDE_EASE },
  },
};
