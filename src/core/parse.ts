import type { BuyerProfile, DateOrder, DecimalStyle } from '../config';
import type { ParsedDateResult } from './types';

export type ParsedNumberResult =
  | { ok: true; value: number }
  | { ok: false; reason: string };

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function parseLocaleNumber(
  raw: string | undefined | null,
  decimalStyle: DecimalStyle = 'dot',
): ParsedNumberResult {
  if (!raw || !raw.trim()) {
    return { ok: false, reason: 'Value is empty' };
  }

  let cleaned = raw
    .trim()
    .replace(/\b(USD|EUR|GBP|INR|CHF|JPY|Rs\.?|INR)\b/gi, '')
    .replace(/[$€£₹\s]/g, '');

  if (!cleaned || !/[0-9]/.test(cleaned)) {
    return { ok: false, reason: `Cannot parse "${raw}" as a number` };
  }

  if (decimalStyle === 'comma') {
    // German/EU style: dots are thousands separators, comma is decimal separator
    if (cleaned.includes(',')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      // e.g. 1.200 -> 1200
      cleaned = cleaned.replace(/\./g, '');
    }
  } else {
    // Dot decimal style: commas are thousands separators
    cleaned = cleaned.replace(/,/g, '');
  }

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { ok: false, reason: `Cannot parse "${raw}" as a number` };
  }

  const value = Number(cleaned);
  if (!Number.isFinite(value)) {
    return { ok: false, reason: `Number out of range: "${raw}"` };
  }
  return { ok: true, value };
}

export function formatLocaleNumber(
  value: number,
  decimalStyle: DecimalStyle = 'dot',
  decimals = 2,
): string {
  const fixed = value.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  if (decimalStyle === 'comma') {
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return decimals > 0 ? `${grouped},${decPart}` : grouped;
  }
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals > 0 ? `${grouped}.${decPart}` : grouped;
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function formatDisplayDate(year: number, month: number, day: number): string {
  return `${day} ${MONTHS_SHORT[month - 1]} ${year}`;
}

function formatIsoDate(year: number, month: number, day: number): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function parseLocaleDate(
  raw: string | undefined | null,
  buyerProfile?: BuyerProfile,
): ParsedDateResult {
  if (!raw || !raw.trim()) {
    return { ok: false, reason: 'Date is empty' };
  }
  const trimmed = raw.trim();

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidYmd(year, month, day)) {
      return { ok: false, reason: `Invalid date "${trimmed}"` };
    }
    return {
      ok: true,
      iso: formatIsoDate(year, month, day),
      display: formatDisplayDate(year, month, day),
      usedOrder: 'YMD',
      ambiguous: false,
    };
  }

  // Named month: "4 Mar 2027" or "04-Mar-2027"
  const dMonY = trimmed.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const month = MONTH_NAME_MAP[dMonY[2].toLowerCase()];
    const year = Number(dMonY[3]);
    if (month && isValidYmd(year, month, day)) {
      return {
        ok: true,
        iso: formatIsoDate(year, month, day),
        display: formatDisplayDate(year, month, day),
        usedOrder: 'DMY',
        ambiguous: false,
      };
    }
  }

  // Named month: "Mar 4, 2027"
  const monDY = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monDY) {
    const month = MONTH_NAME_MAP[monDY[1].toLowerCase()];
    const day = Number(monDY[2]);
    const year = Number(monDY[3]);
    if (month && isValidYmd(year, month, day)) {
      return {
        ok: true,
        iso: formatIsoDate(year, month, day),
        display: formatDisplayDate(year, month, day),
        usedOrder: 'MDY',
        ambiguous: false,
      };
    }
  }

  // Numeric DD/MM/YYYY, MM/DD/YYYY, DD.MM.YYYY, DD-MM-YYYY
  const numMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!numMatch) {
    return { ok: false, reason: `Unrecognised date format "${trimmed}"` };
  }

  const first = Number(numMatch[1]);
  const second = Number(numMatch[2]);
  let year = Number(numMatch[3]);
  if (year < 100) year += 2000;

  const bothLe12 = first <= 12 && second <= 12 && first !== second;

  if (bothLe12 && !buyerProfile) {
    return {
      ok: false,
      ambiguous: true,
      reason: `${trimmed}: date is ambiguous (both ${first} and ${second} could be day or month) for an unknown buyer`,
    };
  }

  // Choose order
  let order: DateOrder;
  if (first > 12) {
    order = 'DMY';
  } else if (second > 12) {
    order = 'MDY';
  } else {
    order = buyerProfile?.date_order || 'DMY';
  }

  const month = order === 'MDY' ? first : second;
  const day = order === 'MDY' ? second : first;

  if (!isValidYmd(year, month, day)) {
    return { ok: false, reason: `Invalid calendar date "${trimmed}"` };
  }

  return {
    ok: true,
    iso: formatIsoDate(year, month, day),
    display: formatDisplayDate(year, month, day),
    usedOrder: order,
    ambiguous: bothLe12,
  };
}

export function normaliseUnit(rawUnit: string | undefined | null): string {
  const u = (rawUnit || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (u === 'DZ' || u === 'DOZ' || u === 'DOZEN' || u === 'DOZENS') return 'DZ';
  if (u === 'PCS' || u === 'PC' || u === 'PIECE' || u === 'PIECES' || u === 'NOS' || u === 'EA') {
    return 'PCS';
  }
  return u || 'PCS';
}

export function convertToRegisterQty(
  qty: number,
  rawUnit: string | undefined | null,
  pcsPerDz: number,
): { qtyPcs: number; unit: string; convertedFromDz: boolean } {
  const unit = normaliseUnit(rawUnit);
  if (unit === 'DZ') {
    return { qtyPcs: qty * pcsPerDz, unit, convertedFromDz: true };
  }
  return { qtyPcs: qty, unit, convertedFromDz: false };
}

export function formatSavedAsValue(
  raw: string | undefined | null,
  type: 'text' | 'number' | 'date',
  buyerProfile?: BuyerProfile,
  options?: { currency?: string; includeCurrency?: boolean },
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '—';

  if (type === 'date') {
    const parsed = parseLocaleDate(trimmed, buyerProfile);
    if (parsed.ok && parsed.display) return parsed.display;
    if (parsed.ambiguous) return 'Needs confirmation';
    return 'Invalid date';
  }

  if (type === 'number') {
    const parsed = parseLocaleNumber(trimmed, buyerProfile?.decimal || 'dot');
    if (!parsed.ok) return 'Invalid number';
    const formatted = formatLocaleNumber(parsed.value, 'dot', 2);
    if (options?.includeCurrency && options.currency?.trim()) {
      return `${options.currency.trim()} ${formatted}`;
    }
    return formatted;
  }

  return trimmed;
}

export function formatLocalDateTime(iso: string | undefined | null): string {
  if (!iso || !iso.trim()) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
