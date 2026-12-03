import type { Settings } from './halftone';

export const MIN_PITCH_MM = 0.01;
export const PITCH_SLIDER_MAX_MM = 50;
export const MAX_GAP_PERCENT = 95;

/** The engine stores mm; percentage is derived so existing patterns don't change. */
export function gapPercentage(s: Pick<Settings, 'pitch' | 'gap'>): number {
  if (!Number.isFinite(s.pitch) || s.pitch <= 0 || !Number.isFinite(s.gap) || s.gap < 0) {
    throw new Error('Dot spacing must be positive and material gap cannot be negative.');
  }
  return s.gap / s.pitch * 100;
}

export function withPitch(s: Settings, pitch: number): Settings {
  if (!Number.isFinite(pitch) || pitch < MIN_PITCH_MM) throw new Error('Dot spacing must be at least 0.01 mm.');
  const ratio = gapPercentage(s) / 100;
  return { ...s, pitch, gap: pitch * ratio };
}

export function withGapPercentage(s: Settings, percentage: number): Settings {
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > MAX_GAP_PERCENT) {
    throw new Error('Material gap must be between 0% and 95% of dot spacing.');
  }
  if (!Number.isFinite(s.pitch) || s.pitch <= 0) throw new Error('Set a positive dot spacing first.');
  return { ...s, gap: s.pitch * percentage / 100 };
}

/** Jittered neighbours can require further reductions at their actual distances. */
export function effectiveMaxDiameter(s: Pick<Settings, 'pitch' | 'gap' | 'maxDiameter'>): number {
  return Math.max(0, Math.min(s.maxDiameter, s.pitch - s.gap));
}
