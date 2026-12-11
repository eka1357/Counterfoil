import { toMappedProviderError } from './errors';
import {
  ProviderConfigError,
  ProviderTimeoutError,
  type ExtractRequest,
  type ExtractionProvider,
} from './types';

export const OLLAMA_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

export class OllamaProvider implements ExtractionProvider {
  readonly mode = 'local' as const;
  readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: { baseUrl: string; model: string; timeoutMs?: number }) {
    this.baseUrl = options.baseUrl.trim().replace(/\/+$/, '') || 'http://localhost:11434';
    this.model = options.model.trim();
    this.timeoutMs =
      typeof options.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : OLLAMA_TIMEOUT_MS;
  }

  async extract(request: ExtractRequest): Promise<unknown> {
    if (!this.model) {
      throw new ProviderConfigError(
        'Local model name is blank. Enter an installed Ollama model in Settings.',
      );
    }

    const url = `${this.baseUrl}/api/chat`;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          keep_alive: '10m',
          format: request.jsonSchema,
          options: { temperature: 0 },
          messages: [
            { role: 'system', content: request.systemPrompt },
            { role: 'user', content: request.documentText },
          ],
        }),
      });
    } catch (err) {
      if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
        const mins = Math.max(1, Math.round(this.timeoutMs / 60000));
        throw new ProviderTimeoutError(
          `Local AI took longer than ${mins} minute${mins === 1 ? '' : 's'} on this PO and stopped. Flagged for manual entry — try a smaller model in Settings or enter manually.`,
        );
      }
      throw toMappedProviderError(err, {
        mode: 'local',
        model: this.model,
        baseUrl: this.baseUrl,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw toMappedProviderError(
        new Error(`Ollama returned HTTP ${res.status}: ${body || res.statusText}`),
        { mode: 'local', model: this.model, baseUrl: this.baseUrl },
      );
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      response?: string;
    };
    const content = data.message?.content ?? data.response;
    if (!content || !content.trim()) {
      throw toMappedProviderError(new Error('Ollama returned an empty response.'), {
        mode: 'local',
        model: this.model,
        baseUrl: this.baseUrl,
      });
    }

    try {
      return JSON.parse(content);
    } catch (err) {
      throw toMappedProviderError(err, {
        mode: 'local',
        model: this.model,
        baseUrl: this.baseUrl,
      });
    }
  }
}
