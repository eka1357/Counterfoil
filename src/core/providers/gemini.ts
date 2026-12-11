import { GoogleGenAI } from '@google/genai';
import { RateLimitError, isRateLimitError, type ExtractRequest, type ExtractionProvider } from './types';

export class GeminiProvider implements ExtractionProvider {
  readonly mode = 'cloud' as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(options: { apiKey: string; model: string }) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
  }

  async extract(request: ExtractRequest): Promise<unknown> {
    if (!this.apiKey) {
      throw new Error(
        'Gemini API key is not configured. Add GEMINI_API_KEY to .env.local, enter it in Settings, or switch to Local mode.',
      );
    }
    if (!this.model) {
      throw new Error('Gemini model name is empty. Set a model name in Settings.');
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
      if (isRateLimitError(err)) {
        throw new RateLimitError(
          err instanceof Error ? err.message : 'Gemini API rate limit exceeded (429).',
        );
      }
      throw err;
    }
  }
}
