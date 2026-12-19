import { createElement, memo, useEffect, useState } from 'react';
import { useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { useAppStore } from '../app/store';

export interface UseAnimatedNumberOptions {
  decimals?: number;
  stiffness?: number;
  damping?: number;
}

function formatNumericValue(val: number, decimals: number): string {
  if (!Number.isFinite(val)) return '0';
  if (decimals <= 0) return String(Math.round(val));
  return val.toFixed(decimals);
}

/**
 * Spring-interpolated numeric formatter with tabular-nums stability and reduced-motion support.
 */
export function useAnimatedNumber(
  value: number,
  options: UseAnimatedNumberOptions = {}
): string {
  const { decimals = 0, stiffness = 320, damping = 32 } = options;
  const osReduced = useReducedMotion();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const reduced = Boolean(osReduced || storeReduced);

  const safeValue = Number.isFinite(value) ? value : 0;
  const motionValue = useMotionValue(safeValue);
  const springValue = useSpring(motionValue, {
    stiffness,
    damping,
    mass: 0.65,
  });

  const [display, setDisplay] = useState<string>(() =>
    formatNumericValue(safeValue, decimals)
  );

  useEffect(() => {
    if (reduced) {
      motionValue.jump(safeValue);
      return;
    }
    motionValue.set(safeValue);
  }, [safeValue, reduced, motionValue]);

  useEffect(() => {
    if (reduced) return;
    const unsubscribe = springValue.on('change', (latest) => {
      setDisplay(formatNumericValue(latest, decimals));
    });
    return unsubscribe;
  }, [springValue, decimals, reduced]);

  return reduced ? formatNumericValue(safeValue, decimals) : display;
}

export interface AnimatedNumberProps extends UseAnimatedNumberOptions {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * Isolated memoized span so spring frames only re-render the text node itself.
 */
export const AnimatedNumber = memo<AnimatedNumberProps>(function AnimatedNumber({
  value,
  decimals = 0,
  stiffness = 320,
  damping = 32,
  prefix = '',
  suffix = '',
  className = '',
}) {
  const formatted = useAnimatedNumber(value, { decimals, stiffness, damping });
  const classes = className ? `tnum ${className}` : 'tnum';
  return createElement('span', { className: classes }, `${prefix}${formatted}${suffix}`);
});
