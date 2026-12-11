import type { ProviderMode } from '../types';

export interface ExtractRequest {
  documentText: string;
  systemPrompt: string;
  jsonSchema: Record<string, unknown>;
}

export interface ExtractionProvider {
  readonly mode: ProviderMode;
  readonly model: string;
  extract(request: ExtractRequest): Promise<unknown>;
}

export class RateLimitError extends Error {
  constructor(message = 'Rate limited (429)') {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class ProviderTimeoutError extends Error {
  constructor(message = 'Provider request timed out') {
    super(message);
    this.name = 'ProviderTimeoutError';
  }
}

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

export function isNonRetryableProviderError(err: unknown): boolean {
  if (isRateLimitError(err) || isTimeoutError(err)) return true;
  if (err instanceof ProviderConfigError) return true;
  if (typeof err === 'object' && err !== null) {
    const name = (err as { name?: string }).name || '';
    if (name === 'ProviderConfigError') return true;
  }
  return false;
}

export function isTimeoutError(err: unknown): boolean {
  if (err instanceof ProviderTimeoutError) return true;
  if (typeof err === 'object' && err !== null) {
    const name = (err as { name?: string }).name || '';
    if (name === 'ProviderTimeoutError' || name === 'AbortError') return true;
  }
  return false;
}

export function isRateLimitError(err: unknown): boolean {
  if (err instanceof RateLimitError) return true;
  if (typeof err === 'object' && err !== null) {
    const status = (err as { status?: number }).status;
    if (status === 429) return true;
    const msg = (err as { message?: string }).message || '';
    if (/\b429\b|RESOURCE_EXHAUSTED|rate[- ]?limit|quota/i.test(msg)) {
      return true;
    }
  }
  return false;
}
