import { ProviderTimeoutError, type ExtractRequest, type ExtractionProvider } from './types';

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
      throw new Error('Ollama model name is empty. Set a model name in Settings.');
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
          `Ollama timed out after ${mins} minute${mins === 1 ? '' : 's'}. Flagged for manual entry; try a smaller local model or enter manually.`,
        );
      }
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Could not reach Ollama at ${this.baseUrl} (${detail}). Ensure Ollama is running and OLLAMA_ORIGINS=${origin} is set.`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Ollama returned HTTP ${res.status}: ${body || res.statusText}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      response?: string;
    };
    const content = data.message?.content ?? data.response;
    if (!content || !content.trim()) {
      throw new Error('Ollama returned an empty response.');
    }

    return JSON.parse(content);
  }
}
