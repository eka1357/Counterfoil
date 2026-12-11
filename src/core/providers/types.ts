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
