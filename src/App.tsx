import { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  WifiOff,
  FileText,
  Settings,
  Upload,
  Table2,
  CheckSquare,
  BarChart3,
  Menu,
  X,
} from 'lucide-react';
import {
  accumulateActiveReviewMs,
  approveAllPassedChecks,
  approveDocument,
  markFirstOpenedInReview,
  rejectDocument,
} from './core/approval';
import { clearExtractionCache, countCachedEntries } from './core/cache';
import { hasBlockingWarnings, runAllChecks } from './core/checks';
import {
  clearOwnerReviewEvents,
  loadOwnerReviewEvents,
  recordOwnerReviewEvent,
  toOwnerReviewEvent,
} from './core/ownerStats';
import {
  MAX_BATCH_FILES,
  applyFieldEditAndRecheck,
  processSinglePo,
} from './core/pipeline';
import { GeminiProvider } from './core/providers/gemini';
import { OllamaProvider } from './core/providers/ollama';
import type { ExtractionProvider } from './core/providers/types';
import { buildSampleRegisterXlsx, parseExistingRegister } from './core/register';
import {
  generateQuickDemoFixtures,
  generateSampleFixtures,
} from './core/samples';
import {
  loadSettings,
  resolveEffectiveGeminiKey,
  saveSettings,
} from './core/settings';
import type {
  AppSettings,
  DocumentResult,
  OwnerReviewEvent,
  RegisterLookup,
} from './core/types';
import { DropZoneScreen } from './ui/DropZoneScreen';
import { OwnerScreen } from './ui/OwnerScreen';
import { ProofScreen } from './ui/ProofScreen';
import { RegisterScreen } from './ui/RegisterScreen';
import { ReviewScreen } from './ui/ReviewScreen';
import { SettingsPanel } from './ui/SettingsPanel';

type TabId = 'upload' | 'review' | 'register' | 'owner' | 'proof' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('upload');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [cacheCount, setCacheCount] = useState<number>(0);

  const [documents, setDocuments] = useState<DocumentResult[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [currentProcessingFile, setCurrentProcessingFile] = useState<string | null>(null);
  const [docStartedAtMs, setDocStartedAtMs] = useState<number | null>(null);
  const [docElapsedSec, setDocElapsedSec] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);

  const [existingRegisterBytes, setExistingRegisterBytes] = useState<Uint8Array | null>(null);
  const [registerFileName, setRegisterFileName] = useState<string | null>(null);
  const [registerLookup, setRegisterLookup] = useState<RegisterLookup | undefined>(undefined);
  const [ownerEvents, setOwnerEvents] = useState<OwnerReviewEvent[]>([]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isProcessing || docStartedAtMs === null) {
      setDocElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setDocElapsedSec(Math.floor((Date.now() - docStartedAtMs) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isProcessing, docStartedAtMs]);

  const refreshCacheCount = useCallback(async () => {
    const c = await countCachedEntries();
    setCacheCount(c);
  }, []);

  const refreshOwnerEvents = useCallback(async () => {
    const loaded = await loadOwnerReviewEvents();
    setOwnerEvents(loaded);
  }, []);

  useEffect(() => {
    void refreshCacheCount();
    void refreshOwnerEvents();
  }, [refreshCacheCount, refreshOwnerEvents]);

  const isHostedDemo = import.meta.env.PROD;
  const effectiveGeminiKey = resolveEffectiveGeminiKey(settings);
  const hasCloudKey = isHostedDemo || Boolean(effectiveGeminiKey);
  const hasEnvKey =
    typeof __DEV_GEMINI_API_KEY__ !== 'undefined' && Boolean(__DEV_GEMINI_API_KEY__);

  const createProvider = useCallback((): ExtractionProvider => {
    if (settings.mode === 'local') {
      return new OllamaProvider({
        baseUrl: settings.ollamaUrl,
        model: settings.ollamaModel,
      });
    }
    return new GeminiProvider({
      apiKey: effectiveGeminiKey,
      model: settings.geminiModel,
      useServerProxy: isHostedDemo,
    });
  }, [settings, effectiveGeminiKey, isHostedDemo]);

  const loadRegisterBytes = useCallback(async (fileName: string, bytes: Uint8Array) => {
    const parsed = await parseExistingRegister(bytes);
    setExistingRegisterBytes(bytes);
    setRegisterFileName(fileName);
    setRegisterLookup(parsed.lookup);

    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.status === 'error' || !doc.extraction) return doc;
        const nextFlags = runAllChecks({
          groundedHeader: doc.groundedHeader,
          groundedLines: doc.groundedLines,
          registerLookup: parsed.lookup,
        });
        return {
          ...doc,
          flags: nextFlags,
          status: hasBlockingWarnings(nextFlags) ? 'needs_review' : 'checks_passed',
        };
      }),
    );

    return parsed.lookup;
  }, []);

  const runBatchItems = useCallback(
    async (
      items: Array<{ id: string; fileName: string; pdfBytes: Uint8Array }>,
      activeLookup?: RegisterLookup,
    ) => {
      if (items.length === 0) return;

      let capped = items;
      if (items.length > MAX_BATCH_FILES) {
        setBatchWarning(
          `Batch capped at ${MAX_BATCH_FILES} files (${items.length} selected; extra files were ignored).`,
        );
        capped = items.slice(0, MAX_BATCH_FILES);
      } else {
        setBatchWarning(null);
      }

      const provider = createProvider();
      setIsProcessing(true);

      const placeholders: DocumentResult[] = capped.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        fileSize: item.pdfBytes.byteLength,
        sha256: '',
        pdfBytes: item.pdfBytes,
        pages: [],
        groundedHeader: {},
        groundedLines: [],
        flags: [],
        status: 'pending',
        approvalStatus: 'pending_approval',
        mode: provider.mode,
        model: provider.model,
        fromCache: false,
        durationMs: 0,
        processedAt: new Date().toISOString(),
        reviewDurationMs: 0,
        edits: [],
      }));

      setDocuments(placeholders);
      setSelectedDocId(placeholders[0]?.id ?? null);

      for (let i = 0; i < capped.length; i++) {
        const item = capped[i];
        setProgressText(`Processing ${i + 1} of ${capped.length}: ${item.fileName}`);
        setCurrentProcessingFile(item.fileName);
        setDocStartedAtMs(Date.now());
        setDocElapsedSec(0);
        setDocuments((prev) =>
          prev.map((d) => (d.id === item.id ? { ...d, status: 'processing' } : d)),
        );

        const result = await processSinglePo({
          id: item.id,
          fileName: item.fileName,
          pdfBytes: item.pdfBytes,
          provider,
          registerLookup: activeLookup,
        });

        setDocuments((prev) => prev.map((d) => (d.id === item.id ? result : d)));
      }

      setProgressText(null);
      setCurrentProcessingFile(null);
      setDocStartedAtMs(null);
      setDocElapsedSec(0);
      setIsProcessing(false);
      await refreshCacheCount();
    },
    [createProvider, refreshCacheCount],
  );

  const handleFilesDropped = async (pdfs: File[], xlsx: File | null) => {
    let activeLookup = registerLookup;
    if (xlsx) {
      try {
        const buf = new Uint8Array(await xlsx.arrayBuffer());
        activeLookup = await loadRegisterBytes(xlsx.name, buf);
      } catch (err) {
        setBatchWarning(
          `Could not read register "${xlsx.name}": ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    if (pdfs.length > 0) {
      const loaded = await Promise.all(
        pdfs.map(async (f, idx) => ({
          id: `upload-${Date.now()}-${idx}`,
          fileName: f.name,
          pdfBytes: new Uint8Array(await f.arrayBuffer()),
        })),
      );
      await runBatchItems(loaded, activeLookup);
    }
  };

  const handleTrySamples = async (count: 6 | 30) => {
    let activeLookup = registerLookup;
    if (!existingRegisterBytes) {
      const sampleXlsx = await buildSampleRegisterXlsx();
      activeLookup = await loadRegisterBytes('Sample_Order_Register.xlsx', sampleXlsx);
    }
    const samples = count === 30 ? generateSampleFixtures() : generateQuickDemoFixtures();
    const items = samples.map((s) => ({
      id: `${s.groundTruth.id}-${Date.now()}`,
      fileName: s.groundTruth.fileName,
      pdfBytes: s.pdfBytes,
    }));
    await runBatchItems(items, activeLookup);
  };

  const handleDownloadSampleRegister = async () => {
    const bytes = await buildSampleRegisterXlsx();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Sample_Order_Register.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleMarkOpenedInReview = useCallback((docId: string) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? markFirstOpenedInReview(d) : d)),
    );
  }, []);

  const handleAddActiveReviewTime = useCallback((docId: string, deltaMs: number) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? accumulateActiveReviewMs(d, deltaMs) : d)),
    );
  }, []);

  const persistDecision = useCallback(
    async (updatedDoc: DocumentResult) => {
      const ev = toOwnerReviewEvent(updatedDoc);
      if (ev) {
        await recordOwnerReviewEvent(ev);
        await refreshOwnerEvents();
      }
    },
    [refreshOwnerEvents],
  );

  const handleApproveDoc = (
    docId: string,
    approverOverride?: string,
  ): { ok: boolean; message?: string } => {
    const target = documents.find((d) => d.id === docId);
    if (!target) return { ok: false, message: 'Document not found.' };
    const effectiveApprover = (approverOverride ?? settings.approverName).trim();
    try {
      const updated = approveDocument(target, { approverName: effectiveApprover });
      if (approverOverride && approverOverride.trim() && approverOverride.trim() !== settings.approverName) {
        setSettings((prev) => ({ ...prev, approverName: effectiveApprover }));
      }
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      void persistDecision(updated);

      const nextPending = documents.find(
        (d) =>
          d.id !== docId &&
          d.status !== 'error' &&
          d.approvalStatus === 'pending_approval',
      );
      if (nextPending) {
        setSelectedDocId(nextPending.id);
      }
      return {
        ok: true,
        message: `${updated.approval?.action === 'corrected' ? 'Corrected & approved' : 'Approved'} "${updated.fileName}" as ${updated.approval?.approverName}.`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Approval blocked.',
      };
    }
  };

  const handleRejectDoc = (
    docId: string,
    reason: string,
    approverOverride?: string,
  ): { ok: boolean; message?: string } => {
    const target = documents.find((d) => d.id === docId);
    if (!target) return { ok: false, message: 'Document not found.' };
    const effectiveApprover = (approverOverride ?? settings.approverName).trim();
    try {
      const updated = rejectDocument(target, {
        approverName: effectiveApprover,
        reason,
      });
      if (approverOverride && approverOverride.trim() && approverOverride.trim() !== settings.approverName) {
        setSettings((prev) => ({ ...prev, approverName: effectiveApprover }));
      }
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      void persistDecision(updated);

      const nextPending = documents.find(
        (d) =>
          d.id !== docId &&
          d.status !== 'error' &&
          d.approvalStatus === 'pending_approval',
      );
      if (nextPending) {
        setSelectedDocId(nextPending.id);
      }
      return {
        ok: true,
        message: `Rejected "${updated.fileName}" (${updated.approval?.reason}).`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Rejection blocked.',
      };
    }
  };

  const handleBulkApprovePassed = (
    approverOverride?: string,
  ): { ok: boolean; message: string } => {
    const effectiveApprover = (approverOverride ?? settings.approverName).trim();
    try {
      const res = approveAllPassedChecks(documents, {
        approverName: effectiveApprover,
      });
      if (approverOverride && approverOverride.trim() && approverOverride.trim() !== settings.approverName) {
        setSettings((prev) => ({ ...prev, approverName: effectiveApprover }));
      }
      setDocuments(res.documents);
      void (async () => {
        for (const d of res.newlyApprovedDocs) {
          const ev = toOwnerReviewEvent(d);
          if (ev) await recordOwnerReviewEvent(ev);
        }
        await refreshOwnerEvents();
      })();
      return {
        ok: true,
        message: `Approved ${res.approvedRowsCount} row${res.approvedRowsCount === 1 ? '' : 's'} across ${res.approvedDocsCount} PO${res.approvedDocsCount === 1 ? '' : 's'} that passed checks (approver: ${effectiveApprover}).`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Bulk approval blocked.',
      };
    }
  };

  const handleEditField = (params: {
    docId: string;
    scope: 'header' | 'line';
    fieldId: string;
    lineIndex?: number;
    newValue: string;
  }) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === params.docId
          ? applyFieldEditAndRecheck(d, {
              scope: params.scope,
              fieldId: params.fieldId,
              lineIndex: params.lineIndex,
              newValue: params.newValue,
              registerLookup,
            })
          : d,
      ),
    );
  };

  const handleClearRegister = () => {
    setExistingRegisterBytes(null);
    setRegisterFileName(null);
    setRegisterLookup(undefined);
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.status === 'error' || !doc.extraction) return doc;
        const nextFlags = runAllChecks({
          groundedHeader: doc.groundedHeader,
          groundedLines: doc.groundedLines,
          registerLookup: undefined,
        });
        return {
          ...doc,
          flags: nextFlags,
          status: hasBlockingWarnings(nextFlags) ? 'needs_review' : 'checks_passed',
        };
      }),
    );
  };

  const primaryNavItems: Array<{ id: TabId; label: string; icon: typeof Upload; count?: number }> = [
    { id: 'upload', label: '1. Drop POs', icon: Upload },
    { id: 'review', label: '2. Review', icon: FileText, count: documents.length || undefined },
    { id: 'register', label: '3. Register', icon: Table2 },
  ];

  const secondaryNavItems: Array<{ id: TabId; label: string; icon: typeof Upload }> = [
    { id: 'owner', label: 'Owner', icon: BarChart3 },
    { id: 'proof', label: 'Proof', icon: CheckSquare },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const selectTab = (id: TabId) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  const stillWorkingText =
    isProcessing && currentProcessingFile && docElapsedSec >= 8
      ? `Still working on ${currentProcessingFile} (${docElapsedSec}s elapsed${
          settings.mode === 'local'
            ? ' — local Ollama can take a few minutes per PO; 10-minute timeout'
            : ''
        })...`
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="bg-[var(--surface)] border-b border-[var(--rule)] px-4 sm:px-6">
        <div className="h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 lg:gap-6 min-w-0">
            <div className="flex items-baseline gap-2 shrink-0">
              <span className="text-[18px] font-semibold tracking-tight text-[var(--ink)]">
                Counterfoil
              </span>
              <span className="text-[12px] text-[var(--ink-muted)] hidden xl:inline">
                POs → checked Excel register
              </span>
            </div>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
              {primaryNavItems.map(({ id, label, icon: Icon, count }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium rounded-[4px] ledger-transition ${
                      active
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[#F3F2ED]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                    {count !== undefined && (
                      <span
                        className={`ml-0.5 px-1.5 py-0.2 text-[11px] font-mono-tabular rounded-[3px] ${
                          active ? 'bg-white/20 text-white' : 'bg-[#EFECE4] text-[var(--ink)]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="mx-2 h-5 border-l border-[var(--rule)]" aria-hidden="true" />

              <div className="flex items-center gap-1" aria-label="Reports and settings">
                {secondaryNavItems.map(({ id, label, icon: Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium rounded-[4px] ledger-transition ${
                        active
                          ? 'bg-[#EFECE4] text-[var(--ink)] border border-[var(--rule)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[#F3F2ED]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => selectTab('settings')}
              title="Click to switch mode or model"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium rounded-[4px] border ledger-transition ${
                settings.mode === 'local'
                  ? 'border-[var(--ok)] bg-[var(--ok-bg)] text-[var(--ok)]'
                  : 'border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)]'
              }`}
            >
              {settings.mode === 'local' ? (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Local · {settings.ollamaModel}</span>
                </>
              ) : (
                <>
                  <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Cloud · {settings.geminiModel}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium border border-[var(--rule)] rounded-[4px] bg-[var(--surface)] text-[var(--ink)]"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden pb-3 pt-2 border-t border-[var(--rule)] space-y-3"
          >
            <div>
              <div className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)] mb-1.5">
                Workflow
              </div>
              <div className="grid grid-cols-1 gap-1">
                {primaryNavItems.map(({ id, label, icon: Icon, count }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`w-full flex items-center justify-between px-3 py-2 text-[13px] font-medium rounded-[4px] ${
                        active
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--ink)] bg-[var(--paper)] hover:bg-[#EFECE4]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-4 h-4" />
                        <span>{label}</span>
                      </span>
                      {count !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 text-[11px] font-mono-tabular rounded-[3px] ${
                            active ? 'bg-white/20 text-white' : 'bg-[#EFECE4] text-[var(--ink)]'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)] mb-1.5">
                Reports &amp; setup
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {secondaryNavItems.map(({ id, label, icon: Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-[12px] font-medium rounded-[4px] border ${
                        active
                          ? 'bg-[#EFECE4] border-[var(--accent)] text-[var(--ink)]'
                          : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink-muted)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        )}
      </header>

      {settings.mode === 'cloud' && (
        <div className="bg-[var(--review-bg)] border-b border-[#E8D5A7] px-6 py-2 text-[12px] text-[#6E4911]">
          Made-up data only. Cloud mode uses Gemini&apos;s free tier, where Google may review
          inputs. Use Local mode for real documents.
        </div>
      )}

      <main className="flex-1 p-6">
        {activeTab === 'upload' && (
          <DropZoneScreen
            mode={settings.mode}
            hasCloudKey={hasCloudKey}
            isHostedDemo={isHostedDemo}
            isOnline={isOnline}
            documents={documents}
            isProcessing={isProcessing}
            progressText={progressText}
            stillWorkingText={stillWorkingText}
            registerFileName={registerFileName}
            registerLookup={registerLookup}
            batchWarning={batchWarning}
            onFilesDropped={handleFilesDropped}
            onTrySamples={handleTrySamples}
            onDownloadSampleRegister={handleDownloadSampleRegister}
            onClearRegister={handleClearRegister}
            onClearBatch={() => {
              setDocuments([]);
              setSelectedDocId(null);
              setBatchWarning(null);
            }}
            onOpenReview={(docId) => {
              if (docId) setSelectedDocId(docId);
              setActiveTab('review');
            }}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'review' && (
          <ReviewScreen
            documents={documents}
            selectedDocId={selectedDocId}
            approverName={settings.approverName}
            onSelectDoc={setSelectedDocId}
            onMarkOpenedInReview={handleMarkOpenedInReview}
            onAddActiveReviewTime={handleAddActiveReviewTime}
            onApproveDoc={handleApproveDoc}
            onRejectDoc={handleRejectDoc}
            onBulkApprovePassed={handleBulkApprovePassed}
            onEditField={handleEditField}
            onGoToUpload={() => setActiveTab('upload')}
          />
        )}

        {activeTab === 'register' && (
          <RegisterScreen
            documents={documents}
            existingRegisterBytes={existingRegisterBytes}
            registerFileName={registerFileName}
            ownerEvents={ownerEvents}
            baselineMinutesPerPo={settings.baselineMinutesPerPo}
            onGoToUpload={() => setActiveTab('upload')}
            onOpenReview={() => setActiveTab('review')}
          />
        )}

        {activeTab === 'owner' && (
          <OwnerScreen
            events={ownerEvents}
            baselineMinutesPerPo={settings.baselineMinutesPerPo}
            onOpenSettings={() => setActiveTab('settings')}
            onClearHistory={async () => {
              await clearOwnerReviewEvents();
              await refreshOwnerEvents();
            }}
          />
        )}

        {activeTab === 'proof' && (
          <ProofScreen
            createProvider={createProvider}
            mode={settings.mode}
            model={settings.mode === 'local' ? settings.ollamaModel : settings.geminiModel}
            hasCloudKey={hasCloudKey}
            baselineMinutesPerPo={settings.baselineMinutesPerPo}
            onGenerateSamples={generateSampleFixtures}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPanel
            settings={settings}
            onChange={setSettings}
            onClearCache={async () => {
              const count = await clearExtractionCache();
              await refreshCacheCount();
              return count;
            }}
            cacheCount={cacheCount}
            hasEnvGeminiKey={hasEnvKey}
            isHostedDemo={isHostedDemo}
          />
        )}
      </main>
    </div>
  );
}
