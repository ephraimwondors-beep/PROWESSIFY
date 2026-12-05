import confetti from 'canvas-confetti';

export interface ConfettiOrigin {
  x: number;
  y: number;
}

const CELEBRATION_COLORS = ['#3730A3', '#818CF8', '#047857', '#BE123C', '#D97706'];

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

export function getElementConfettiOrigin(element?: HTMLElement | null): ConfettiOrigin | undefined {
  if (!element || typeof window === 'undefined') return undefined;
  try {
    const rect = element.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0) || window.innerWidth <= 0 || window.innerHeight <= 0) {
      return undefined;
    }
    const x = Math.min(0.95, Math.max(0.05, (rect.left + rect.width / 2) / window.innerWidth));
    const y = Math.min(0.9, Math.max(0.1, (rect.top + rect.height / 2) / window.innerHeight));
    return { x, y };
  } catch {
    return undefined;
  }
}

export function triggerMilestoneConfetti(origin?: ConfettiOrigin): void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;
  try {
    const baseOrigin = origin ?? { x: 0.5, y: 0.6 };
    void confetti({
      particleCount: 70,
      spread: 72,
      startVelocity: 38,
      scalar: 0.95,
      ticks: 160,
      origin: baseOrigin,
      colors: CELEBRATION_COLORS,
      disableForReducedMotion: true,
    });

    window.setTimeout(() => {
      try {
        void confetti({
          particleCount: 38,
          angle: 60,
          spread: 55,
          startVelocity: 34,
          scalar: 0.85,
          origin: { x: 0.18, y: 0.65 },
          colors: CELEBRATION_COLORS,
          disableForReducedMotion: true,
        });
        void confetti({
          particleCount: 38,
          angle: 120,
          spread: 55,
          startVelocity: 34,
          scalar: 0.85,
          origin: { x: 0.82, y: 0.65 },
          colors: CELEBRATION_COLORS,
          disableForReducedMotion: true,
        });
      } catch {
        // Ignore confetti canvas errors in restricted environments
      }
    }, 160);
  } catch {
    // Ignore confetti canvas errors in restricted environments
  }
}

export function triggerHabitConfetti(
  origin?: ConfettiOrigin,
  allDoneToday = false
): void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;
  try {
    const baseOrigin = origin ?? { x: 0.5, y: 0.6 };
    void confetti({
      particleCount: allDoneToday ? 65 : 42,
      spread: allDoneToday ? 70 : 56,
      startVelocity: allDoneToday ? 34 : 28,
      scalar: 0.85,
      ticks: 130,
      origin: baseOrigin,
      colors: CELEBRATION_COLORS,
      disableForReducedMotion: true,
    });

    if (allDoneToday) {
      window.setTimeout(() => {
        try {
          void confetti({
            particleCount: 35,
            spread: 80,
            startVelocity: 32,
            scalar: 0.9,
            origin: { x: 0.5, y: 0.52 },
            colors: CELEBRATION_COLORS,
            disableForReducedMotion: true,
          });
        } catch {
          // Ignore confetti canvas errors in restricted environments
        }
      }, 150);
    }
  } catch {
    // Ignore confetti canvas errors in restricted environments
  }
}
