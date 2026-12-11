import { del, get, keys, set } from 'idb-keyval';
import type { ProviderMode, RawExtraction } from './types';

export interface CachedExtractionRecord {
  sha256: string;
  mode: ProviderMode;
  model: string;
  cachedAt: string;
  extraction: RawExtraction;
}

const PREFIX_EXACT = 'cf:extract:';
const PREFIX_SHA = 'cf:sha:';

const memoryFallback = new Map<string, CachedExtractionRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function exactKey(sha256: string, mode: ProviderMode, model: string): string {
  return `${PREFIX_EXACT}${sha256}:${mode}:${model}`;
}

function shaKey(sha256: string): string {
  return `${PREFIX_SHA}${sha256}`;
}

export async function getCachedExtraction(
  sha256: string,
  mode: ProviderMode,
  model: string,
): Promise<CachedExtractionRecord | undefined> {
  const key = exactKey(sha256, mode, model);
  if (!hasIndexedDb()) {
    return memoryFallback.get(key);
  }
  try {
    return await get<CachedExtractionRecord>(key);
  } catch {
    return memoryFallback.get(key);
  }
}

export async function getAnyCachedBySha(
  sha256: string,
): Promise<CachedExtractionRecord | undefined> {
  const key = shaKey(sha256);
  if (!hasIndexedDb()) {
    return memoryFallback.get(key);
  }
  try {
    return await get<CachedExtractionRecord>(key);
  } catch {
    return memoryFallback.get(key);
  }
}

export async function setCachedExtraction(record: CachedExtractionRecord): Promise<void> {
  const k1 = exactKey(record.sha256, record.mode, record.model);
  const k2 = shaKey(record.sha256);
  memoryFallback.set(k1, record);
  memoryFallback.set(k2, record);

  if (!hasIndexedDb()) return;
  try {
    await set(k1, record);
    await set(k2, record);
  } catch {
    // Ignore storage quota errors
  }
}

export async function countCachedEntries(): Promise<number> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallback.keys()).filter((k) => k.startsWith(PREFIX_EXACT)).length;
  }
  try {
    const allKeys = await keys();
    return allKeys.filter((k) => typeof k === 'string' && k.startsWith(PREFIX_EXACT)).length;
  } catch {
    return 0;
  }
}

export async function clearExtractionCache(): Promise<number> {
  const memCount = Array.from(memoryFallback.keys()).filter((k) =>
    k.startsWith(PREFIX_EXACT),
  ).length;
  memoryFallback.clear();

  if (!hasIndexedDb()) return memCount;
  try {
    const allKeys = await keys();
    const ourKeys = allKeys.filter(
      (k): k is string =>
        typeof k === 'string' && (k.startsWith(PREFIX_EXACT) || k.startsWith(PREFIX_SHA)),
    );
    const exactCount = ourKeys.filter((k) => k.startsWith(PREFIX_EXACT)).length;
    await Promise.all(ourKeys.map((k) => del(k)));
    return exactCount;
  } catch {
    return memCount;
  }
}
