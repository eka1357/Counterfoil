import { GoogleGenAI } from '@google/genai';
import { toMappedProviderError } from './errors';
import { ProviderConfigError, type ExtractRequest, type ExtractionProvider } from './types';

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
      throw new ProviderConfigError(
        'Cloud mode needs a Gemini API key. Add one in Settings, or switch to Local mode.',
      );
    }
    if (!this.model) {
      throw new ProviderConfigError(
        'Cloud model name is blank. Choose a Gemini Flash model in Settings.',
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
