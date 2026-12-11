import ExcelJS from 'exceljs';
import { checksConfig, fieldsConfig, findBuyerProfile } from '../config';
import { assertAllApprovedForRegister } from './approval';
import { aggregateWeeklySavings, toOwnerReviewEvent } from './ownerStats';
import { convertToRegisterQty, parseLocaleDate, parseLocaleNumber } from './parse';
import { SAMPLE_BASELINE_ROWS } from './samples';
import type {
  ApprovalStatus,
  AuditLog,
  CheckStatus,
  DocumentResult,
  GroundedField,
  OwnerReviewEvent,
  RegisterLookup,
  WeeklySavingsRow,
} from './types';

export interface RegisterRowPreview {
  docId: string;
  checkStatus: CheckStatus;
  checkLabel: 'Checks passed' | 'Needs review' | 'Needs manual entry';
  approvalStatus: ApprovalStatus;
  approvalLabel: 'Pending approval' | 'Approved' | 'Corrected' | 'Rejected' | 'Not approvable';
  approver: string;
  approvedAt: string;
  why: string;
  values: Record<string, string | number>;
}

export interface RegisterColumnDef {
  key: string;
  header: string;
  width: number;
  isNumeric?: boolean;
}

export function getRegisterColumns(): RegisterColumnDef[] {
  const headerCols: RegisterColumnDef[] = fieldsConfig.header.map((f) => ({
    key: f.id,
    header: f.label,
    width: f.id === 'buyer_name' ? 28 : f.id === 'buyer_gstin' ? 19 : 15,
    isNumeric: f.type === 'number',
  }));

  const lineCols: RegisterColumnDef[] = fieldsConfig.line.map((f) => ({
    key: f.id,
    header: f.label,
    width: f.id === 'description' ? 28 : 14,
    isNumeric: f.type === 'number',
  }));

  return [
    { key: 'status', header: 'Check Status', width: 16 },
    { key: 'approval', header: 'Approval', width: 18 },
    { key: 'approver', header: 'Approver', width: 18 },
    { key: 'approved_at', header: 'Approved at', width: 22 },
    { key: 'why', header: 'Why', width: 46 },
    ...headerCols,
    ...lineCols,
    { key: 'qty_pcs', header: `Qty in ${fieldsConfig.register_unit}`, width: 13, isNumeric: true },
    { key: 'source', header: 'Source', width: 28 },
    { key: 'processed_at', header: 'Processed at', width: 22 },
    { key: 'mode', header: 'Mode', width: 12 },
  ];
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('').trim();
    }
  }
  return String(val).trim();
}

export async function parseExistingRegister(
  xlsxBytes: Uint8Array,
): Promise<{ lookup: RegisterLookup; existingRowCount: number; sheetName: string }> {
  const workbook = new ExcelJS.Workbook();
  const ab = xlsxBytes.buffer.slice(
    xlsxBytes.byteOffset,
    xlsxBytes.byteOffset + xlsxBytes.byteLength,
  );
  await workbook.xlsx.load(ab as ArrayBuffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return {
      lookup: {
        existingPoNumbers: new Map(),
        lastPrices: new Map(),
        existingRowCount: 0,
        sheetName: 'Order Register',
      },
      existingRowCount: 0,
      sheetName: 'Order Register',
    };
  }

  const colIndexByHeader = new Map<string, number>();
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    const label = cellToString(cell.value).toLowerCase();
    if (label) {
      colIndexByHeader.set(label, colNumber);
    }
  });

  const findCol = (aliases: string[]): number | undefined => {
    for (const a of aliases) {
      const hit = colIndexByHeader.get(a.toLowerCase());
      if (hit !== undefined) return hit;
    }
    return undefined;
  };

  const poCol = findCol(['po number', 'po_number', 'po no', 'po']);
  const buyerCol = findCol(['buyer', 'buyer name', 'buyer_name']);
  const styleCol = findCol(['style', 'style code', 'style_code', 'sku']);
  const unitCol = findCol(['unit']);
  const priceCol = findCol(['unit price', 'unit_price', 'price']);
  const pcsCol = findCol(['qty in pcs', 'qty_pcs']);
  const qtyCol = findCol(['qty', 'quantity']);

  const existingPoNumbers = new Map<string, number>();
  const lastPrices = new Map<
    string,
    { unitPricePcs: number; rawPrice: number; poNumber: string; row: number }
  >();

  const pcsPerDz = checksConfig.checks.unit_dz_pcs.pcs_per_dz;
  let dataRows = 0;

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const poVal = poCol ? cellToString(row.getCell(poCol).value) : '';
    const buyerVal = buyerCol ? cellToString(row.getCell(buyerCol).value) : '';
    const styleVal = styleCol ? cellToString(row.getCell(styleCol).value) : '';
    const priceVal = priceCol ? cellToString(row.getCell(priceCol).value) : '';
    const unitVal = unitCol ? cellToString(row.getCell(unitCol).value) : 'PCS';
    const qtyVal = qtyCol ? cellToString(row.getCell(qtyCol).value) : '';
    const pcsVal = pcsCol ? cellToString(row.getCell(pcsCol).value) : '';

    if (!poVal && !styleVal && !buyerVal) return;
    dataRows++;

    if (poVal && !existingPoNumbers.has(poVal.toUpperCase())) {
      existingPoNumbers.set(poVal.toUpperCase(), rowNumber);
    }

    if (styleVal && priceVal) {
      const buyerProfile = findBuyerProfile(buyerVal);
      const parsedPrice = parseLocaleNumber(priceVal, buyerProfile?.decimal || 'dot');
      if (parsedPrice.ok) {
        let unitPricePcs = parsedPrice.value;
        const { convertedFromDz } = convertToRegisterQty(1, unitVal, pcsPerDz);
        if (convertedFromDz) {
          unitPricePcs = parsedPrice.value / pcsPerDz;
        } else if (qtyVal && pcsVal) {
          const q = parseLocaleNumber(qtyVal, buyerProfile?.decimal || 'dot');
          const p = parseLocaleNumber(pcsVal, 'dot');
          if (q.ok && p.ok && q.value > 0 && p.value > q.value) {
            unitPricePcs = (parsedPrice.value * q.value) / p.value;
          }
        }
        const styleKey = styleVal.toLowerCase();
        const rec = {
          unitPricePcs,
          rawPrice: parsedPrice.value,
          poNumber: poVal,
          row: rowNumber,
        };
        if (buyerVal) {
          lastPrices.set(`${buyerVal.toLowerCase()}::${styleKey}`, rec);
        }
        lastPrices.set(`*::${styleKey}`, rec);
      }
    }
  });

  return {
    lookup: {
      existingPoNumbers,
      lastPrices,
      existingRowCount: dataRows,
      sheetName: sheet.name,
    },
    existingRowCount: dataRows,
    sheetName: sheet.name,
  };
}

function getFieldValueForRegister(
  field: GroundedField | undefined,
  type: 'text' | 'number' | 'date',
  buyerProfile: ReturnType<typeof findBuyerProfile>,
): string | number {
  const raw = field?.sourceText?.trim() || '';
  if (!raw) return '';
  if (type === 'number') {
    const parsed = parseLocaleNumber(raw, buyerProfile?.decimal || 'dot');
    return parsed.ok ? parsed.value : raw;
  }
  if (type === 'date') {
    const parsed = parseLocaleDate(raw, buyerProfile);
    return parsed.ok && parsed.iso ? parsed.iso : raw;
  }
  return raw;
}

function formatApprovalLabel(
  status: ApprovalStatus,
): 'Pending approval' | 'Approved' | 'Corrected' | 'Rejected' {
  if (status === 'approved') return 'Approved';
  if (status === 'corrected') return 'Corrected';
  if (status === 'rejected') return 'Rejected';
  return 'Pending approval';
}

function formatCheckLabel(status: CheckStatus): 'Checks passed' | 'Needs review' | 'Needs manual entry' {
  if (status === 'checks_passed') return 'Checks passed';
  if (status === 'error') return 'Needs manual entry';
  return 'Needs review';
}

export function buildRegisterPreviewRows(documents: DocumentResult[]): RegisterRowPreview[] {
  const rows: RegisterRowPreview[] = [];
  const pcsPerDz = checksConfig.checks.unit_dz_pcs.pcs_per_dz;

  for (const doc of documents) {
    const checkLabel = formatCheckLabel(doc.status);
    const approvalLabel: RegisterRowPreview['approvalLabel'] =
      doc.status === 'error' ? 'Not approvable' : formatApprovalLabel(doc.approvalStatus);
    const approver = doc.approval?.approverName || '—';
    const approvedAt = doc.approval?.timestamp || '—';

    const editSummary =
      doc.edits.length > 0
        ? `Edits: ${doc.edits.map((e) => `${e.fieldKey}: "${e.from}"->"${e.to}"`).join('; ')}`
        : '';

    const baseWhyParts: string[] = [];
    if (doc.status === 'error') {
      baseWhyParts.push(doc.errorMessage || 'Document processing failed');
    } else if (doc.approvalStatus === 'rejected' && doc.approval?.reason) {
      baseWhyParts.push(`Rejected: ${doc.approval.reason}`);
    }
    if (doc.flags.length > 0) {
      baseWhyParts.push(doc.flags.map((f) => f.message).join(' | '));
    }
    if (editSummary) {
      baseWhyParts.push(editSummary);
    }

    const buyerProfile = findBuyerProfile(doc.groundedHeader.buyer_name?.sourceText);
    const decimal = buyerProfile?.decimal || 'dot';

    const headerValues: Record<string, string | number> = {};
    for (const def of fieldsConfig.header) {
      headerValues[def.id] = getFieldValueForRegister(
        doc.groundedHeader[def.id],
        def.type,
        buyerProfile,
      );
    }

    if (doc.groundedLines.length === 0) {
      const sourcePage = doc.pages[0]?.pageNumber ?? 1;
      rows.push({
        docId: doc.id,
        checkStatus: doc.status,
        checkLabel,
        approvalStatus: doc.approvalStatus,
        approvalLabel,
        approver,
        approvedAt,
        why: baseWhyParts.join(' | ') || (doc.status === 'checks_passed' ? 'All checks passed' : 'No line items found'),
        values: {
          ...headerValues,
          qty_pcs: '',
          source: `${doc.fileName} (p.${sourcePage})`,
          processed_at: doc.processedAt,
          mode: doc.mode === 'local' ? 'Local' : 'Cloud',
        },
      });
      continue;
    }

    doc.groundedLines.forEach((line, lineIdx) => {
      const lineValues: Record<string, string | number> = {};
      let firstPage: number | undefined;
      for (const def of fieldsConfig.line) {
        const gf = line[def.id];
        if (firstPage === undefined && gf?.page) firstPage = gf.page;
        lineValues[def.id] = getFieldValueForRegister(gf, def.type, buyerProfile);
      }

      const qtyParsed = parseLocaleNumber(line.qty?.sourceText, decimal);
      const unitRaw = line.unit?.sourceText;
      const qtyPcs = qtyParsed.ok
        ? convertToRegisterQty(qtyParsed.value, unitRaw, pcsPerDz).qtyPcs
        : '';

      const lineFlags = doc.flags.filter(
        (f) => f.lineIndex === undefined || f.lineIndex === lineIdx,
      );
      const lineParts: string[] = [];
      if (doc.approvalStatus === 'rejected' && doc.approval?.reason) {
        lineParts.push(`Rejected: ${doc.approval.reason}`);
      }
      if (lineFlags.length > 0) {
        lineParts.push(lineFlags.map((f) => f.message).join(' | '));
      }
      if (editSummary) {
        lineParts.push(editSummary);
      }

      rows.push({
        docId: doc.id,
        checkStatus: doc.status,
        checkLabel,
        approvalStatus: doc.approvalStatus,
        approvalLabel,
        approver,
        approvedAt,
        why: lineParts.join(' | '),
        values: {
          ...headerValues,
          ...lineValues,
          qty_pcs: qtyPcs,
          source: `${doc.fileName} (p.${firstPage ?? 1})`,
          processed_at: doc.processedAt,
          mode: doc.mode === 'local' ? 'Local' : 'Cloud',
        },
      });
    });
  }

  return rows;
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FF1C2430' }, size: 10 };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF3F2ED' },
  };
  row.eachCell((cell) => {
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFE3E1DA' } },
      bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
      left: { style: 'thin', color: { argb: 'FFE3E1DA' } },
      right: { style: 'thin', color: { argb: 'FFE3E1DA' } },
    };
  });
}

function styleStatusCell(cell: ExcelJS.Cell, isGreen: boolean): void {
  cell.font = {
    bold: true,
    color: { argb: isGreen ? 'FF2E7D4F' : 'FFB7791F' },
    size: 10,
  };
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: isGreen ? 'FFEBF5EF' : 'FFFFF4DC' },
  };
}

function writeWeeklySavingsSheet(
  workbook: ExcelJS.Workbook,
  rows: WeeklySavingsRow[],
): void {
  const existing = workbook.getWorksheet('Weekly savings');
  if (existing) {
    workbook.removeWorksheet(existing.id);
  }
  const sheet = workbook.addWorksheet('Weekly savings');
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.columns = [
    { header: 'ISO Week Start (Monday)', key: 'weekStart', width: 22 },
    { header: 'Week Range', key: 'weekLabel', width: 25 },
    { header: 'POs Approved', key: 'posApproved', width: 14 },
    { header: 'Rows Approved', key: 'rowsApproved', width: 14 },
    { header: 'Rows Corrected', key: 'rowsCorrected', width: 15 },
    { header: 'Rows Rejected', key: 'rowsRejected', width: 14 },
    { header: 'Review Time (min)', key: 'totalReviewMinutes', width: 18 },
    { header: 'Manual Baseline (min/PO)', key: 'baseline', width: 24 },
    { header: 'Hours Saved', key: 'hoursSavedDisplay', width: 28 },
  ];
  styleHeaderRow(sheet.getRow(1));

  for (const r of rows) {
    const added = sheet.addRow({
      weekStart: r.weekStart,
      weekLabel: r.weekLabel,
      posApproved: r.posApproved,
      rowsApproved: r.rowsApproved,
      rowsCorrected: r.rowsCorrected,
      rowsRejected: r.rowsRejected,
      totalReviewMinutes: r.totalReviewMinutes,
      baseline: r.baselineMinutesPerPo ?? 'Unset',
      hoursSavedDisplay: r.hoursSavedDisplay,
    });
    added.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        bottom: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        left: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        right: { style: 'thin', color: { argb: 'FFE3E1DA' } },
      };
    });
  }
}

export async function appendToRegisterWorkbook(params: {
  existingXlsxBytes?: Uint8Array | null;
  documents: DocumentResult[];
  weeklySavings?: WeeklySavingsRow[];
  baselineMinutesPerPo?: number | null;
}): Promise<Uint8Array> {
  // Hard approval gate in core: refuse to write any row lacking a human approval record.
  assertAllApprovedForRegister(params.documents);

  const workbook = new ExcelJS.Workbook();
  const cols = getRegisterColumns();

  let sheet: ExcelJS.Worksheet;
  let colMap: Map<string, number>;

  if (params.existingXlsxBytes) {
    const ab = params.existingXlsxBytes.buffer.slice(
      params.existingXlsxBytes.byteOffset,
      params.existingXlsxBytes.byteOffset + params.existingXlsxBytes.byteLength,
    );
    await workbook.xlsx.load(ab as ArrayBuffer);
    sheet = workbook.worksheets[0] || workbook.addWorksheet('Order Register');

    colMap = new Map();
    const headerRow = sheet.getRow(1);
    let maxCol = 0;
    headerRow.eachCell((cell, colNumber) => {
      const text = cellToString(cell.value).toLowerCase();
      if (text) colMap.set(text, colNumber);
      maxCol = Math.max(maxCol, colNumber);
    });

    for (const col of cols) {
      if (!colMap.has(col.header.toLowerCase())) {
        maxCol += 1;
        const cell = headerRow.getCell(maxCol);
        cell.value = col.header;
        cell.font = { bold: true, color: { argb: 'FF1C2430' }, size: 10 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF3F2ED' },
        };
        sheet.getColumn(maxCol).width = col.width;
        colMap.set(col.header.toLowerCase(), maxCol);
      }
    }
  } else {
    sheet = workbook.addWorksheet('Order Register');
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    styleHeaderRow(sheet.getRow(1));
    colMap = new Map(cols.map((c, idx) => [c.header.toLowerCase(), idx + 1]));
  }

  const previewRows = buildRegisterPreviewRows(params.documents);
  for (const r of previewRows) {
    const rowValues: Array<string | number> = [];
    const setVal = (headerLabel: string, val: string | number) => {
      const idx = colMap.get(headerLabel.toLowerCase());
      if (idx !== undefined) {
        rowValues[idx - 1] = val;
      }
    };

    setVal('Check Status', r.checkLabel);
    setVal('Approval', r.approvalLabel);
    setVal('Approver', r.approver);
    setVal('Approved at', r.approvedAt);
    setVal('Why', r.why);
    for (const col of cols) {
      if (
        col.key === 'status' ||
        col.key === 'approval' ||
        col.key === 'approver' ||
        col.key === 'approved_at' ||
        col.key === 'why'
      ) {
        continue;
      }
      setVal(col.header, r.values[col.key] ?? '');
    }

    const appended = sheet.addRow(rowValues);
    appended.eachCell((cell) => {
      cell.font = { color: { argb: 'FF1C2430' }, size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        bottom: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        left: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        right: { style: 'thin', color: { argb: 'FFE3E1DA' } },
      };
    });

    const checkColIdx = colMap.get('check status');
    if (checkColIdx) {
      styleStatusCell(appended.getCell(checkColIdx), r.checkLabel === 'Checks passed');
    }
    const approvalColIdx = colMap.get('approval');
    if (approvalColIdx) {
      styleStatusCell(appended.getCell(approvalColIdx), r.approvalLabel === 'Approved');
    }
  }

  const savingsRows =
    params.weeklySavings ??
    aggregateWeeklySavings(
      params.documents
        .map(toOwnerReviewEvent)
        .filter((e): e is OwnerReviewEvent => Boolean(e)),
      params.baselineMinutesPerPo ?? null,
    );
  writeWeeklySavingsSheet(workbook, savingsRows);

  const out = await workbook.xlsx.writeBuffer();
  return new Uint8Array(out as ArrayBuffer);
}

export async function buildSampleRegisterXlsx(): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Order Register');
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const cols = getRegisterColumns();
  sheet.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  styleHeaderRow(sheet.getRow(1));

  for (const seed of SAMPLE_BASELINE_ROWS) {
    const row = sheet.addRow({
      status: 'Checks passed',
      approval: 'Approved',
      approver: 'Seed Baseline',
      approved_at: '2027-01-23T09:16:00Z',
      why: '',
      po_number: seed.poNumber,
      buyer_name: seed.buyerName,
      po_date: seed.poDate,
      ship_date: seed.shipDate,
      currency: seed.currency,
      incoterm: 'FOB',
      port_of_loading: seed.portOfLoading,
      port_of_discharge: seed.portOfDischarge,
      payment_terms: '',
      buyer_gstin: '',
      total_amount: seed.totalAmount,
      style_code: seed.styleCode,
      description: seed.description,
      qty: seed.qty,
      unit: seed.unit,
      unit_price: seed.unitPrice,
      line_amount: seed.lineAmount,
      qty_pcs: seed.qtyPcs,
      source: seed.source,
      processed_at: '2027-01-23T09:15:00Z',
      mode: 'Local',
    });
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        bottom: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        left: { style: 'thin', color: { argb: 'FFE3E1DA' } },
        right: { style: 'thin', color: { argb: 'FFE3E1DA' } },
      };
    });
    styleStatusCell(row.getCell(1), true);
    styleStatusCell(row.getCell(2), true);
  }

  const buf = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export function buildAuditLog(
  documents: DocumentResult[],
  registerFileName: string,
): AuditLog {
  return {
    generatedAt: new Date().toISOString(),
    appVersion: '0.2.0',
    registerFileName,
    documents: documents.map((d) => ({
      fileName: d.fileName,
      sha256: d.sha256,
      checkStatus: d.status,
      approvalStatus: d.approvalStatus,
      approval: d.approval ?? null,
      mode: d.mode,
      model: d.model,
      fromCache: d.fromCache,
      durationMs: d.durationMs,
      reviewDurationMs: d.reviewDurationMs,
      firstOpenedInReviewAt: d.firstOpenedInReviewAt ?? null,
      processedAt: d.processedAt,
      extraction: d.extraction ?? null,
      flags: d.flags,
      edits: d.edits,
      strippedPrefixes: [
        ...Object.entries(d.groundedHeader)
          .filter(([, gf]) => Boolean(gf.strippedPrefix))
          .map(([k, gf]) => ({
            fieldKey: k,
            strippedPrefix: gf.strippedPrefix!,
            raw: gf.originalSourceText || '',
            cleaned: gf.sourceText,
          })),
        ...d.groundedLines.flatMap((line, idx) =>
          Object.entries(line)
            .filter(([, gf]) => Boolean(gf.strippedPrefix))
            .map(([k, gf]) => ({
              fieldKey: `line:${idx}:${k}`,
              strippedPrefix: gf.strippedPrefix!,
              raw: gf.originalSourceText || '',
              cleaned: gf.sourceText,
            })),
        ),
      ],
      approver: d.approval?.approverName ?? d.approvedBy ?? null,
      approvedAt: d.approval?.timestamp ?? d.approvedAt ?? null,
    })),
  };
}
