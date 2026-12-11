import { checksConfig } from '../config';
import type { AppSettings } from './types';

const SETTINGS_STORAGE_KEY = 'counterfoil.settings.v1';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
export const DEFAULT_OLLAMA_MODEL = 'qwen2.5:7b';

function getEnvDefault(
  key: 'GEMINI_API_KEY' | 'GEMINI_MODEL' | 'OLLAMA_URL' | 'OLLAMA_MODEL',
): string {
  if (key === 'GEMINI_API_KEY' && typeof __DEV_GEMINI_API_KEY__ !== 'undefined') {
    return __DEV_GEMINI_API_KEY__;
  }
  if (key === 'GEMINI_MODEL' && typeof __DEV_GEMINI_MODEL__ !== 'undefined') {
    return __DEV_GEMINI_MODEL__;
  }
  if (key === 'OLLAMA_URL' && typeof __DEV_OLLAMA_URL__ !== 'undefined') {
    return __DEV_OLLAMA_URL__;
  }
  if (key === 'OLLAMA_MODEL' && typeof __DEV_OLLAMA_MODEL__ !== 'undefined') {
    return __DEV_OLLAMA_MODEL__;
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key] || '';
  }
  return '';
}

export function getShippedDefaultBaseline(): number | null {
  const val = checksConfig.time.manual_minutes_per_po;
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

export function getShippedBaselineNote(): string | null {
  if (getShippedDefaultBaseline() === null) return null;
  const note = checksConfig.time._note?.trim();
  return note || null;
}

export function getDefaultSettings(): AppSettings {
  return {
    mode: 'cloud',
    geminiModel: getEnvDefault('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL,
    geminiApiKey: '',
    ollamaUrl: getEnvDefault('OLLAMA_URL') || DEFAULT_OLLAMA_URL,
    ollamaModel: getEnvDefault('OLLAMA_MODEL') || DEFAULT_OLLAMA_MODEL,
    approverName: '',
    baselineMinutesPerPo: getShippedDefaultBaseline(),
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (typeof localStorage === 'undefined') {
    return defaults;
  }
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const baseline =
      typeof parsed.baselineMinutesPerPo === 'number' &&
      Number.isFinite(parsed.baselineMinutesPerPo) &&
      parsed.baselineMinutesPerPo > 0
        ? parsed.baselineMinutesPerPo
        : defaults.baselineMinutesPerPo;

    return {
      mode: parsed.mode === 'local' ? 'local' : 'cloud',
      geminiModel: parsed.geminiModel?.trim() || defaults.geminiModel,
      geminiApiKey: parsed.geminiApiKey ?? '',
      ollamaUrl: parsed.ollamaUrl?.trim() || defaults.ollamaUrl,
      ollamaModel: parsed.ollamaModel?.trim() || defaults.ollamaModel,
      approverName: typeof parsed.approverName === 'string' ? parsed.approverName : '',
      baselineMinutesPerPo: baseline,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveEffectiveGeminiKey(settings: AppSettings): string {
  return settings.geminiApiKey.trim() || getEnvDefault('GEMINI_API_KEY').trim();
}
