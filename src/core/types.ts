import type { DateOrder } from '../config';

export type ProviderMode = 'cloud' | 'local';

export type CheckId =
  | 'not_on_page'
  | 'required_fields'
  | 'line_math'
  | 'po_total'
  | 'unit_dz_pcs'
  | 'date_ambiguous'
  | 'ship_after_po'
  | 'duplicate_po'
  | 'price_jump'
  | 'gstin_format'
  | 'unknown_buyer';

export interface PdfTextItem {
  text: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Normalised [0..1] coordinates relative to page width/height, origin top-left */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export interface PdfPageData {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  items: PdfTextItem[];
}

export interface PdfDocumentData {
  fileName: string;
  fileSize: number;
  sha256: string;
  pages: PdfPageData[];
  fullText: string;
  isScannedOrEmpty: boolean;
}

export interface RawFieldValue {
  source_text: string;
}

export interface RawExtraction {
  header: Record<string, RawFieldValue | null | undefined>;
  lines: Array<Record<string, RawFieldValue | null | undefined>>;
  not_found: string[];
}

export interface HighlightBox {
  page: number;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export interface GroundedField {
  fieldId: string;
  scope: 'header' | 'line';
  lineIndex?: number;
  sourceText: string;
  grounded: boolean;
  boxes: HighlightBox[];
  page?: number;
  notFoundReported?: boolean;
  edited?: boolean;
  originalSourceText?: string;
  strippedPrefix?: string;
}

export type CheckSeverity = 'warning' | 'note';

export interface CheckFlag {
  id: CheckId;
  severity: CheckSeverity;
  title: string;
  message: string;
  /** Key to highlight in the Review UI, e.g. "ship_date" or "line:2:line_amount" */
  fieldKey?: string;
  lineIndex?: number;
}

export interface EditLogEntry {
  timestamp: string;
  fieldKey: string;
  lineIndex?: number;
  from: string;
  to: string;
}

export type CheckStatus =
  | 'pending'
  | 'processing'
  | 'checks_passed'
  | 'needs_review'
  | 'error';

export type ApprovalAction = 'approved' | 'corrected' | 'rejected';

export type ApprovalStatus = 'pending_approval' | ApprovalAction;

export interface ApprovalRecord {
  approverName: string;
  timestamp: string;
  action: ApprovalAction;
  reason?: string;
  edits: EditLogEntry[];
}

export interface DocumentResult {
  id: string;
  fileName: string;
  fileSize: number;
  sha256: string;
  pdfBytes?: Uint8Array;
  pages: PdfPageData[];
  extraction?: RawExtraction;
  groundedHeader: Record<string, GroundedField>;
  groundedLines: Array<Record<string, GroundedField>>;
  flags: CheckFlag[];
  /** Automated check outcome, separate from human approval */
  status: CheckStatus;
  /** Human approval gate state; every extracted row starts as pending_approval */
  approvalStatus: ApprovalStatus;
  approval?: ApprovalRecord;
  errorMessage?: string;
  mode: ProviderMode;
  model: string;
  fromCache: boolean;
  rateLimitedNotice?: boolean;
  durationMs: number;
  processedAt: string;
  firstOpenedInReviewAt?: string;
  activeReviewMs?: number;
  reviewDurationMs: number;
  edits: EditLogEntry[];
  approvedBy?: string;
  approvedAt?: string;
}

export interface OwnerReviewEvent {
  id: string;
  docId: string;
  fileName: string;
  sha256: string;
  poNumber: string;
  buyerName: string;
  rowCount: number;
  action: ApprovalAction;
  approverName: string;
  approvedAt: string;
  reviewDurationMs: number;
}

export interface WeeklySavingsRow {
  weekStart: string;
  weekLabel: string;
  posApproved: number;
  rowsApproved: number;
  rowsCorrected: number;
  rowsRejected: number;
  totalReviewMinutes: number;
  baselineMinutesPerPo: number | null;
  hoursSaved: number | null;
  hoursSavedDisplay: string;
}

export interface RegisterLookup {
  /** Normalised PO number (uppercase, trimmed) -> 1-based Excel row number */
  existingPoNumbers: Map<string, number>;
  /** Key: `${buyerNormalised}::${styleNormalised}` or `*::${styleNormalised}` -> last known unit price */
  lastPrices: Map<string, { unitPricePcs: number; rawPrice: number; poNumber: string; row: number }>;
  existingRowCount: number;
  sheetName: string;
}

export interface ParsedDateResult {
  ok: boolean;
  iso?: string;
  display?: string;
  usedOrder?: DateOrder;
  ambiguous?: boolean;
  reason?: string;
}

export interface AppSettings {
  mode: ProviderMode;
  geminiModel: string;
  geminiApiKey: string;
  ollamaUrl: string;
  ollamaModel: string;
  approverName: string;
  /** Manual baseline minutes per PO measured by stopwatch; null until entered */
  baselineMinutesPerPo: number | null;
}

export interface AuditDocumentEntry {
  fileName: string;
  sha256: string;
  checkStatus: CheckStatus;
  approvalStatus: ApprovalStatus;
  approval: ApprovalRecord | null;
  mode: ProviderMode;
  model: string;
  fromCache: boolean;
  durationMs: number;
  reviewDurationMs: number;
  firstOpenedInReviewAt: string | null;
  processedAt: string;
  extraction: RawExtraction | null;
  flags: CheckFlag[];
  edits: EditLogEntry[];
  strippedPrefixes: Array<{ fieldKey: string; strippedPrefix: string; raw: string; cleaned: string }>;
  approver: string | null;
  approvedAt: string | null;
}

export interface AuditLog {
  generatedAt: string;
  appVersion: string;
  registerFileName: string;
  documents: AuditDocumentEntry[];
}
