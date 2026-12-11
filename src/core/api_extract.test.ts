import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_BODY_BYTES,
  RATE_LIMIT_MAX_REQUESTS,
  handleApiExtract,
  resetRateLimiterForTests,
} from '../../api/extract';
import { GeminiProvider } from './providers/gemini';
import { RateLimitError } from './providers/types';

describe('api/extract serverless proxy', () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it('rejects non-POST requests and bodies over 200 KB', async () => {
    const getRes = await handleApiExtract({
      method: 'GET',
      ip: '1.2.3.4',
      rawBody: '',
    });
    expect(getRes.status).toBe(405);

    const bigBody = JSON.stringify({
      documentText: 'x'.repeat(MAX_BODY_BYTES + 100),
      schema: { type: 'object' },
    });
    const bigRes = await handleApiExtract({
      method: 'POST',
      ip: '1.2.3.4',
      rawBody: bigBody,
    });
    expect(bigRes.status).toBe(413);

    const headerBigRes = await handleApiExtract({
      method: 'POST',
      ip: '1.2.3.4',
      contentLengthHeader: String(MAX_BODY_BYTES + 1),
      rawBody: '{}',
    });
    expect(headerBigRes.status).toBe(413);
  });

  it('rate-limits per IP after 20 requests in 10 minutes with 429 and clear message', async () => {
    const payload = JSON.stringify({
      documentText: 'PO Number: HL-2701',
      schema: { type: 'object' },
      model: 'gemini-3.5-flash-lite',
    });
    const fakeGen = async () => '{"header":{},"lines":[],"not_found":[]}';

    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      const ok = await handleApiExtract({
        method: 'POST',
        ip: '10.0.0.1',
        rawBody: payload,
        nowMs: 1_000_000 + i * 1000,
        env: { GEMINI_API_KEY: 'secret-test-key' },
        generateFn: fakeGen,
      });
      expect(ok.status).toBe(200);
    }

    const blocked = await handleApiExtract({
      method: 'POST',
      ip: '10.0.0.1',
      rawBody: payload,
      nowMs: 1_030_000,
      env: { GEMINI_API_KEY: 'secret-test-key' },
      generateFn: fakeGen,
    });
    expect(blocked.status).toBe(429);
    expect((blocked.body as { error: string }).error).toContain('20 requests per 10 minutes');

    // Different IP is unaffected
    const otherIp = await handleApiExtract({
      method: 'POST',
      ip: '10.0.0.2',
      rawBody: payload,
      nowMs: 1_030_000,
      env: { GEMINI_API_KEY: 'secret-test-key' },
      generateFn: fakeGen,
    });
    expect(otherIp.status).toBe(200);
  });

  it('uses server GEMINI_API_KEY, returns raw JSON, and never leaks the key in responses or errors', async () => {
    const secret = 'AIzaSyTestSecretKey999';
    const payload = JSON.stringify({
      documentText: 'PO Number: HL-2701',
      schema: { type: 'object' },
    });

    const missingKey = await handleApiExtract({
      method: 'POST',
      ip: '2.2.2.2',
      rawBody: payload,
      env: {},
    });
    expect(missingKey.status).toBe(503);

    let receivedApiKey = '';
    let receivedModel = '';
    const okRes = await handleApiExtract({
      method: 'POST',
      ip: '2.2.2.2',
      rawBody: payload,
      env: { GEMINI_API_KEY: secret, GEMINI_MODEL: 'gemini-3.5-flash-lite' },
      generateFn: async ({ apiKey, model }) => {
        receivedApiKey = apiKey;
        receivedModel = model;
        return '{"header":{"po_number":{"source_text":"HL-2701"}},"lines":[],"not_found":[]}';
      },
    });
    expect(okRes.status).toBe(200);
    expect(receivedApiKey).toBe(secret);
    expect(receivedModel).toBe('gemini-3.5-flash-lite');
    expect(JSON.stringify(okRes.body)).not.toContain(secret);

    const errRes = await handleApiExtract({
      method: 'POST',
      ip: '2.2.2.3',
      rawBody: payload,
      env: { GEMINI_API_KEY: secret },
      generateFn: async () => {
        throw new Error(`Upstream failed with key ${secret}`);
      },
    });
    expect(JSON.stringify(errRes.body)).not.toContain(secret);
    expect(JSON.stringify(errRes.body)).toContain('[redacted]');
  });

  it('calls /api/extract when GeminiProvider runs in useServerProxy mode and maps 429 to RateLimitError', async () => {
    const origFetch = globalThis.fetch;
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> | null = null;

    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ header: { po_number: { source_text: 'HL-2701' } }, lines: [], not_found: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const provider = new GeminiProvider({
        apiKey: '',
        model: 'gemini-3.5-flash-lite',
        useServerProxy: true,
      });

      const res = (await provider.extract({
        documentText: 'PO Number: HL-2701',
        systemPrompt: 'sys',
        jsonSchema: { type: 'object' },
      })) as { header: { po_number: { source_text: string } } };

      expect(capturedUrl).toBe('/api/extract');
      expect(capturedBody).toMatchObject({
        documentText: 'PO Number: HL-2701',
        model: 'gemini-3.5-flash-lite',
        schema: { type: 'object' },
      });
      expect(res.header.po_number.source_text).toBe('HL-2701');

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      await expect(
        provider.extract({
          documentText: 'PO Number: HL-2701',
          systemPrompt: 'sys',
          jsonSchema: { type: 'object' },
        }),
      ).rejects.toBeInstanceOf(RateLimitError);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
