import { GoogleGenAI } from '@google/genai';
import { toMappedProviderError } from './errors';
import { ProviderConfigError, type ExtractRequest, type ExtractionProvider } from './types';

export class GeminiProvider implements ExtractionProvider {
  readonly mode = 'cloud' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly useServerProxy: boolean;
  private readonly proxyUrl: string;

  constructor(options: {
    apiKey: string;
    model: string;
    useServerProxy?: boolean;
    proxyUrl?: string;
  }) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    this.useServerProxy = Boolean(options.useServerProxy);
    this.proxyUrl = options.proxyUrl || '/api/extract';
  }

  async extract(request: ExtractRequest): Promise<unknown> {
    if (!this.model) {
      throw new ProviderConfigError(
        'Cloud model name is blank. Choose a Gemini Flash model in Settings.',
      );
    }

    if (this.useServerProxy) {
      let res: Response;
      try {
        res = await fetch(this.proxyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            documentText: request.documentText,
            schema: request.jsonSchema,
            model: this.model,
            systemPrompt: request.systemPrompt,
          }),
        });
      } catch (err) {
        throw toMappedProviderError(err, { mode: 'cloud', model: this.model });
      }

      const rawText = await res.text();
      if (!res.ok) {
        let serverError = rawText;
        try {
          const parsed = JSON.parse(rawText) as { error?: string };
          if (typeof parsed.error === 'string' && parsed.error.trim()) {
            serverError = parsed.error;
          }
        } catch {
          // Use raw text fallback
        }
        throw toMappedProviderError(new Error(`HTTP ${res.status}: ${serverError}`), {
          mode: 'cloud',
          model: this.model,
        });
      }

      try {
        return JSON.parse(rawText);
      } catch (err) {
        throw toMappedProviderError(err, { mode: 'cloud', model: this.model });
      }
    }

    if (!this.apiKey) {
      throw new ProviderConfigError(
        'Cloud mode needs a Gemini API key. Add one in Settings, or switch to Local mode.',
      );
    }

    const ai = new GoogleGenAI({ apiKey: this.apiKey });

    try {
      const response = await ai.models.generateContent({
        model: this.model,
        contents: request.documentText,
        config: {
          systemInstruction: request.systemPrompt,
          responseMimeType: 'application/json',
          responseJsonSchema: request.jsonSchema,
          temperature: 0,
        },
      });

      const text = response.text;
      if (!text || !text.trim()) {
        throw new Error('Gemini returned an empty response.');
      }
      return JSON.parse(text);
    } catch (err) {
      throw toMappedProviderError(err, { mode: 'cloud', model: this.model });
    }
  }
}
