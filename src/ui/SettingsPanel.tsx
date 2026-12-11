import React, { useState } from 'react';
import { Trash2, WifiOff, Cloud, Check, Terminal, AlertTriangle } from 'lucide-react';
import type { AppSettings } from '../core/types';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_URL,
  getShippedBaselineNote,
  getShippedDefaultBaseline,
} from '../core/settings';

interface SettingsPanelProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onClearCache: () => Promise<number>;
  cacheCount: number;
  hasEnvGeminiKey: boolean;
  isHostedDemo?: boolean;
}

const README_HOW_TO_RUN_URL = 'https://github.com/eka1357/Counterfoil#how-to-run';

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onChange,
  onClearCache,
  cacheCount,
  hasEnvGeminiKey,
  isHostedDemo = false,
}) => {
  const [clearedMsg, setClearedMsg] = useState<string | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';

  const handleClear = async () => {
    const count = await onClearCache();
    setClearedMsg(`Cleared ${count} cached extraction${count === 1 ? '' : 's'}.`);
    setTimeout(() => setClearedMsg(null), 3000);
  };

  const approverEmpty = !settings.approverName.trim();
  const shippedBaseline = getShippedDefaultBaseline();
  const shippedNote = getShippedBaselineNote();

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-6 space-y-4">
        <h2 className="text-[16px] font-semibold text-[var(--ink)]">
          Approval &amp; Owner Baseline
        </h2>

        <div>
          <label htmlFor="approver-name" className="block text-[12px] font-medium text-[var(--ink)] mb-1">
            Approver name <span className="text-[var(--error)]">*</span> (required before anyone can approve)
          </label>
          <input
            id="approver-name"
            type="text"
            value={settings.approverName}
            placeholder="Enter your name (e.g. Asha Rao)"
            onChange={(e) => onChange({ ...settings, approverName: e.target.value })}
            className={`w-full max-w-sm px-3 py-1.5 text-[14px] border rounded-[4px] bg-[var(--surface)] ${
              approverEmpty ? 'border-[var(--review)]' : 'border-[var(--rule)]'
            }`}
          />
          {approverEmpty ? (
            <p className="text-[12px] text-[var(--review)] mt-1 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Approver name is blank — approvals are blocked until a name is entered.</span>
            </p>
          ) : (
            <p className="text-[12px] text-[var(--ink-muted)] mt-1">
              Recorded with timestamp and any field edits in the Excel register and audit.json.
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-[var(--rule)]">
          <label
            htmlFor="baseline-minutes"
            className="block text-[12px] font-medium text-[var(--ink)] mb-1"
          >
            Manual baseline minutes per PO (measured by stopwatch)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              id="baseline-minutes"
              type="number"
              min="0"
              step="0.1"
              value={settings.baselineMinutesPerPo ?? ''}
              placeholder="Blank until measured"
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  onChange({ ...settings, baselineMinutesPerPo: null });
                  return;
                }
                const val = Number(raw);
                onChange({
                  ...settings,
                  baselineMinutesPerPo: Number.isFinite(val) && val > 0 ? val : null,
                });
              }}
              className="w-full max-w-[200px] px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
            />
            {shippedBaseline !== null && settings.baselineMinutesPerPo !== shippedBaseline && (
              <button
                type="button"
                onClick={() => onChange({ ...settings, baselineMinutesPerPo: shippedBaseline })}
                className="text-[12px] text-[var(--accent)] hover:underline"
              >
                Reset to shipped default ({shippedBaseline} min)
              </button>
            )}
          </div>
          <p className="text-[12px] text-[var(--ink-muted)] mt-1">
            {shippedNote
              ? `${shippedNote} Change here to override for your team.`
              : 'Measured by stopwatch over ~10 manual POs. Leave empty until measured; Owner savings stays "Needs baseline, not calculated" rather than guessing.'}
          </p>
        </div>
      </section>

      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-6">
        <h2 className="text-[16px] font-semibold text-[var(--ink)] mb-1">Provider mode</h2>
        <p className="text-[12px] text-[var(--ink-muted)] mb-4">
          Choose where purchase order text is sent for field extraction.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChange({ ...settings, mode: 'cloud' })}
            className={`text-left p-4 rounded-[4px] border ledger-transition ${
              settings.mode === 'cloud'
                ? 'border-[var(--accent)] bg-[#F2F6FA]'
                : 'border-[var(--rule)] bg-[var(--surface)] hover:bg-[#F7F6F2]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-[14px]">
              <Cloud className="w-4 h-4 text-[var(--accent)]" />
              <span>Cloud mode (Gemini)</span>
              {settings.mode === 'cloud' && <Check className="w-4 h-4 text-[var(--accent)] ml-auto" />}
            </div>
            <p className="text-[12px] text-[var(--ink-muted)] mt-1">
              Uses Gemini free tier. Made-up / demo data only; Google may review inputs.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChange({ ...settings, mode: 'local' })}
            className={`text-left p-4 rounded-[4px] border ledger-transition ${
              settings.mode === 'local'
                ? 'border-[var(--accent)] bg-[#F2F6FA]'
                : 'border-[var(--rule)] bg-[var(--surface)] hover:bg-[#F7F6F2]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-[14px]">
              <WifiOff className="w-4 h-4 text-[var(--ok)]" />
              <span>Local mode (Ollama)</span>
              {settings.mode === 'local' && <Check className="w-4 h-4 text-[var(--accent)] ml-auto" />}
            </div>
            <p className="text-[12px] text-[var(--ink-muted)] mt-1">
              Runs on your machine via Ollama. Nothing leaves the office. Works offline (requires
              running Counterfoil locally).
            </p>
          </button>
        </div>
      </section>

      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-6 space-y-4">
        <h2 className="text-[16px] font-semibold text-[var(--ink)]">Cloud settings (Gemini)</h2>

        <div>
          <label htmlFor="gemini-model" className="block text-[12px] font-medium text-[var(--ink)] mb-1">
            Gemini model name
          </label>
          <input
            id="gemini-model"
            type="text"
            value={settings.geminiModel}
            onChange={(e) => onChange({ ...settings, geminiModel: e.target.value })}
            placeholder={DEFAULT_GEMINI_MODEL}
            className="w-full px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
          />
          <p className="text-[12px] text-[var(--ink-muted)] mt-1">
            Default: <span className="font-mono-tabular">{DEFAULT_GEMINI_MODEL}</span>. Use a free-tier Flash model.
          </p>
        </div>

        {isHostedDemo ? (
          <p className="text-[12px] text-[var(--ink-muted)] bg-[var(--paper)] border border-[var(--rule)] rounded-[4px] px-3 py-2">
            Hosted demo: Cloud requests go through <code className="font-mono-tabular">/api/extract</code>{' '}
            so the Gemini API key stays on the server.
          </p>
        ) : (
          <div>
            <label htmlFor="gemini-key" className="block text-[12px] font-medium text-[var(--ink)] mb-1">
              Gemini API key {hasEnvGeminiKey ? '(optional — .env.local key detected)' : ''}
            </label>
            <input
              id="gemini-key"
              type="password"
              value={settings.geminiApiKey}
              onChange={(e) => onChange({ ...settings, geminiApiKey: e.target.value })}
              placeholder={hasEnvGeminiKey ? 'Using key from environment (.env.local)' : 'Paste free-tier AI Studio API key'}
              className="w-full px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
            />
            <p className="text-[12px] text-[var(--ink-muted)] mt-1">
              Stored only in this browser&apos;s localStorage. Never bundled into source code or git.
            </p>
          </div>
        )}
      </section>

      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-6 space-y-4">
        <h2 className="text-[16px] font-semibold text-[var(--ink)]">Local settings (Ollama)</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ollama-url" className="block text-[12px] font-medium text-[var(--ink)] mb-1">
              Ollama base URL
            </label>
            <input
              id="ollama-url"
              type="text"
              value={settings.ollamaUrl}
              onChange={(e) => onChange({ ...settings, ollamaUrl: e.target.value })}
              placeholder={DEFAULT_OLLAMA_URL}
              className="w-full px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
            />
          </div>

          <div>
            <label htmlFor="ollama-model" className="block text-[12px] font-medium text-[var(--ink)] mb-1">
              Ollama model name
            </label>
            <input
              id="ollama-model"
              type="text"
              value={settings.ollamaModel}
              onChange={(e) => onChange({ ...settings, ollamaModel: e.target.value })}
              placeholder={DEFAULT_OLLAMA_MODEL}
              className="w-full px-3 py-1.5 text-[14px] font-mono-tabular border border-[var(--rule)] rounded-[4px] bg-[var(--surface)]"
            />
          </div>
        </div>

        <div className="bg-[var(--paper)] border border-[var(--rule)] rounded-[4px] p-4 text-[12px] space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
            <Terminal className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Ollama setup help (offline / office laptop)</span>
          </div>
          {isHostedDemo && (
            <p className="text-[#6E4911] bg-[var(--review-bg)] border border-[#E8D5A7] rounded-[4px] px-3 py-2">
              Local mode needs the app run locally on your machine with Ollama. Follow{' '}
              <a
                href={README_HOW_TO_RUN_URL}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium text-[var(--accent)]"
              >
                How to run locally in README
              </a>
              .
            </p>
          )}
          <ol className="list-decimal list-inside space-y-1 text-[var(--ink-muted)]">
            <li>
              Install Ollama from <span className="font-mono-tabular text-[var(--ink)]">ollama.com</span> and pull an
              instruct model: <code className="font-mono-tabular text-[var(--ink)]">ollama pull {settings.ollamaModel || DEFAULT_OLLAMA_MODEL}</code>
            </li>
            <li>
              Allow this browser origin by setting{' '}
              <code className="font-mono-tabular text-[var(--ink)]">OLLAMA_ORIGINS={origin}</code> and restarting Ollama.
            </li>
            <li>
              Start serving locally (<code className="font-mono-tabular text-[var(--ink)]">ollama serve</code>), then run POs even with Wi-Fi off.
            </li>
          </ol>
        </div>
      </section>

      <section className="bg-[var(--surface)] border border-[var(--rule)] rounded-[4px] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[14px] font-medium text-[var(--ink)]">Extraction cache (IndexedDB)</div>
            <div className="text-[12px] text-[var(--ink-muted)]">
              {cacheCount} cached PO extraction{cacheCount === 1 ? '' : 's'} keyed by SHA-256.
            </div>
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] hover:bg-[#FDECEB] hover:border-[var(--error)] hover:text-[var(--error)] ledger-transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear cache</span>
          </button>
        </div>
        {clearedMsg && <p className="text-[12px] text-[var(--ok)]">{clearedMsg}</p>}
      </section>
    </div>
  );
};
