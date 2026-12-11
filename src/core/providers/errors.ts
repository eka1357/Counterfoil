import type { ProviderMode } from '../types';
import {
  ProviderConfigError,
  ProviderTimeoutError,
  RateLimitError,
  isRateLimitError,
  isTimeoutError,
} from './types';

export interface ProviderErrorContext {
  mode: ProviderMode;
  model: string;
  baseUrl?: string;
  origin?: string;
}

function extractRawErrorDetails(err: unknown): { status?: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  let status: number | undefined =
    typeof err === 'object' && err !== null && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  let message = rawMessage;

  // Unwrap Google GenAI or Ollama embedded JSON error payloads when present
  const jsonMatch = rawMessage.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as {
        error?: string | { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (typeof parsed.error === 'string') {
        message = parsed.error;
      } else if (parsed.error && typeof parsed.error === 'object') {
        if (typeof parsed.error.code === 'number' && status === undefined) {
          status = parsed.error.code;
        }
        if (typeof parsed.error.message === 'string') {
          message = parsed.error.message;
        }
      } else if (typeof parsed.message === 'string') {
        message = parsed.message;
      }
    } catch {
      // Keep original message if embedded JSON is partial
    }
  }

  if (status === undefined) {
    const codeMatch = rawMessage.match(/\bHTTP\s+(\d{3})\b|\b(401|403|404|429|500|502|503|504)\b/);
    if (codeMatch) {
      status = Number(codeMatch[1] || codeMatch[2]);
    }
  }

  return { status, message: message.trim() };
}

export function formatProviderErrorMessage(
  err: unknown,
  ctx: ProviderErrorContext,
): { message: string; kind: 'rate_limit' | 'timeout' | 'config' | 'transient' } {
  const { status, message } = extractRawErrorDetails(err);
  const lower = message.toLowerCase();
  const origin =
    ctx.origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');

  if (isRateLimitError(err) || status === 429) {
    return {
      kind: 'rate_limit',
      message:
        'Gemini free-tier rate limit reached (429). Wait a minute and retry, or switch to Local mode.',
    };
  }

  if (isTimeoutError(err)) {
    return {
      kind: 'timeout',
      message:
        ctx.mode === 'local'
          ? 'Local AI took longer than 10 minutes on this PO and stopped. Flagged for manual entry — try a smaller model in Settings or enter manually.'
          : 'The AI request timed out on this PO. Try again or enter it manually.',
    };
  }

  if (
    ctx.mode === 'cloud' &&
    (!ctx.model.trim() || lower.includes('model name is empty'))
  ) {
    return {
      kind: 'config',
      message: 'Cloud model name is blank. Choose a Gemini Flash model in Settings.',
    };
  }

  if (
    ctx.mode === 'local' &&
    (!ctx.model.trim() || lower.includes('model name is empty'))
  ) {
    return {
      kind: 'config',
      message: 'Local model name is blank. Enter an installed Ollama model in Settings.',
    };
  }

  if (
    lower.includes('api key is not configured') ||
    lower.includes('api key is missing') ||
    lower.includes('missing api key')
  ) {
    return {
      kind: 'config',
      message:
        'Cloud mode needs a Gemini API key. Add one in Settings, or switch to Local mode.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unregistered callers')
  ) {
    return {
      kind: 'config',
      message:
        'Your Gemini API key was rejected or lacks permission. Check the key in Settings, or switch to Local mode.',
    };
  }

  if (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('no longer available') ||
    (lower.includes('model') && lower.includes('not found'))
  ) {
    if (ctx.mode === 'local') {
      return {
        kind: 'config',
        message: `Local model "${ctx.model}" is not installed in Ollama. Run "ollama pull ${ctx.model}" or pick another model in Settings.`,
      };
    }
    return {
      kind: 'config',
      message: `Cloud model "${ctx.model}" is unavailable or retired. Open Settings and select a supported model (such as gemini-3.5-flash-lite).`,
    };
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('fetch failed')
  ) {
    if (ctx.mode === 'local') {
      const base = ctx.baseUrl || 'http://localhost:11434';
      return {
        kind: 'config',
        message: `Could not reach Ollama at ${base}. Make sure Ollama is running and allows ${origin} (OLLAMA_ORIGINS=${origin}).`,
      };
    }
    return {
      kind: 'config',
      message:
        'Could not reach Gemini (check your internet connection), or switch to Local mode to work offline.',
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('internal error')
  ) {
    return {
      kind: 'transient',
      message: `The ${ctx.mode === 'local' ? 'local AI' : 'Gemini'} service is temporarily busy (${status ?? 'server error'}). Try again shortly, or enter this PO manually.`,
    };
  }

  if (
    lower.includes('empty response') ||
    lower.includes('unexpected token') ||
    lower.includes('json') ||
    (err instanceof Error && err.name === 'ZodError')
  ) {
    return {
      kind: 'transient',
      message:
        'The AI reply could not be read as PO fields. Flagged for manual entry.',
    };
  }

  return {
    kind: 'transient',
    message: message || 'Could not extract fields from this PO. Flagged for manual entry.',
  };
}

export function toMappedProviderError(err: unknown, ctx: ProviderErrorContext): Error {
  const mapped = formatProviderErrorMessage(err, ctx);
  if (mapped.kind === 'rate_limit') return new RateLimitError(mapped.message);
  if (mapped.kind === 'timeout') return new ProviderTimeoutError(mapped.message);
  if (mapped.kind === 'config') return new ProviderConfigError(mapped.message);
  return new Error(mapped.message);
}
