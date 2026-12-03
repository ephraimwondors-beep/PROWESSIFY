import { clip } from "./db.ts";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function parseFiniteNumber(
  raw: unknown,
  opts: {
    fieldName: string;
    min: number;
    max: number;
    integer?: boolean;
    fallback?: number;
    required?: boolean;
  }
): ValidationResult<number> {
  if (raw === undefined || raw === null || raw === "") {
    if (opts.required) {
      return { ok: false, error: `${opts.fieldName} is required.` };
    }
    if (opts.fallback !== undefined) {
      return { ok: true, value: opts.fallback };
    }
    return { ok: false, error: `${opts.fieldName} is required.` };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `${opts.fieldName} must be a valid finite number.` };
  }
  if (num < opts.min || num > opts.max) {
    return {
      ok: false,
      error: `${opts.fieldName} must be between ${opts.min} and ${opts.max}.`,
    };
  }
  return {
    ok: true,
    value: opts.integer ? Math.round(num) : num,
  };
}

export function isValidCalendarIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseValidIsoDate(
  raw: unknown,
  opts: {
    fieldName: string;
    fallback?: string;
    required?: boolean;
    maxFutureDays?: number;
    minYear?: number;
  }
): ValidationResult<string> {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    if (opts.required) {
      return { ok: false, error: `${opts.fieldName} is required.` };
    }
    return { ok: true, value: opts.fallback ?? new Date().toISOString().slice(0, 10) };
  }
  const trimmed = String(raw).trim();
  if (!isValidCalendarIsoDate(trimmed)) {
    return {
      ok: false,
      error: `${opts.fieldName} must be a valid calendar date formatted as YYYY-MM-DD.`,
    };
  }
  const year = Number(trimmed.slice(0, 4));
  if (opts.minYear !== undefined && year < opts.minYear) {
    return { ok: false, error: `${opts.fieldName} year must be ${opts.minYear} or later.` };
  }
  if (opts.maxFutureDays !== undefined) {
    const maxIso = new Date(Date.now() + opts.maxFutureDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (trimmed > maxIso) {
      return {
        ok: false,
        error: `${opts.fieldName} cannot be more than ${opts.maxFutureDays} day(s) in the future.`,
      };
    }
  }
  return { ok: true, value: trimmed };
}

export function parseStringArray(
  raw: unknown,
  maxItems: number,
  maxItemLen: number
): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, maxItems)
    .map((item) => clip(String(item ?? ""), maxItemLen))
    .filter(Boolean);
}

export function parsePagination(
  query: Record<string, unknown> | undefined,
  defaultLimit = 50,
  maxLimit = 100
): { limit: number; offset: number; hasExplicitPagination: boolean } {
  const rawLimit = query?.limit;
  const rawOffset = query?.offset;
  const hasExplicitPagination = rawLimit !== undefined || rawOffset !== undefined;
  let limit = defaultLimit;
  let offset = 0;

  if (rawLimit !== undefined) {
    const parsedLimit = Number(rawLimit);
    if (Number.isFinite(parsedLimit) && parsedLimit >= 1) {
      limit = Math.min(maxLimit, Math.floor(parsedLimit));
    }
  }
  if (rawOffset !== undefined) {
    const parsedOffset = Number(rawOffset);
    if (Number.isFinite(parsedOffset) && parsedOffset >= 0) {
      offset = Math.min(100_000, Math.floor(parsedOffset));
    }
  }
  return { limit, offset, hasExplicitPagination };
}

export function validateEmail(raw: unknown): ValidationResult<string> {
  const email = String(raw ?? "").trim().toLowerCase();
  if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please provide a valid email address." };
  }
  return { ok: true, value: email };
}

export function validatePasswordStrength(
  raw: unknown,
  minLength = 8
): ValidationResult<string> {
  const pw = String(raw ?? "");
  if (pw.length < minLength || pw.length > 128) {
    return {
      ok: false,
      error: `Password must be between ${minLength} and 128 characters long.`,
    };
  }
  return { ok: true, value: pw };
}

export function parseAllowedEnum<T extends string>(
  raw: unknown,
  allowed: Set<T>,
  fallback: T
): T {
  const s = String(raw ?? "").trim() as T;
  return allowed.has(s) ? s : fallback;
}
