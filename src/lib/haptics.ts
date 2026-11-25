import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticStyle = 'nav' | 'selection' | 'success' | 'error';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  nav: 12,
  selection: 8,
  success: [14, 40, 24],
  error: [30, 45, 30],
};

export function isHapticsSupported(): boolean {
  if (Capacitor.isNativePlatform()) {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  );
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function triggerHaptic(style: HapticStyle = 'nav'): boolean {
  if (prefersReducedMotion()) {
    return false;
  }

  if (Capacitor.isNativePlatform()) {
    try {
      if (style === 'nav') {
        void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
      } else if (style === 'selection') {
        void Haptics.selectionChanged().catch(() => undefined);
      } else if (style === 'success') {
        void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
      } else {
        void Haptics.notification({ type: NotificationType.Error }).catch(() => undefined);
      }
      return true;
    } catch {
      return false;
    }
  }

  if (!isHapticsSupported()) {
    return false;
  }

  try {
    return navigator.vibrate(HAPTIC_PATTERNS[style]);
  } catch {
    return false;
  }
}

export const hapticNav = () => triggerHaptic('nav');
export const hapticSelection = () => triggerHaptic('selection');
export const hapticSuccess = () => triggerHaptic('success');
export const hapticError = () => triggerHaptic('error');
