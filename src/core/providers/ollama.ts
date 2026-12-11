import type { ExtractRequest, ExtractionProvider } from './types';

export class OllamaProvider implements ExtractionProvider {
  readonly mode = 'local' as const;
  readonly model: string;
  private readonly baseUrl: string;

  constructor(options: { baseUrl: string; model: string }) {
    this.baseUrl = options.baseUrl.trim().replace(/\/+$/, '') || 'http://localhost:11434';
    this.model = options.model.trim();
  }

  async extract(request: ExtractRequest): Promise<unknown> {
    if (!this.model) {
      throw new Error('Ollama model name is empty. Set a model name in Settings.');
    }

    const url = `${this.baseUrl}/api/chat`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Could not reach Ollama at ${this.baseUrl} (${detail}). Ensure Ollama is running and OLLAMA_ORIGINS=${origin} is set.`,
      );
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
