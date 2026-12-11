import {
  checksConfig,
  fieldsConfig,
  findBuyerProfile,
  type BuyerProfile,
  type DecimalStyle,
} from '../config';
import {
  convertToRegisterQty,
  formatLocaleNumber,
  normaliseUnit,
  parseLocaleDate,
  parseLocaleNumber,
} from './parse';
import type { CheckFlag, GroundedField, RegisterLookup } from './types';

export interface CheckContext {
  groundedHeader: Record<string, GroundedField>;
  groundedLines: Array<Record<string, GroundedField>>;
  registerLookup?: RegisterLookup;
  buyerProfile?: BuyerProfile;
}

function getDecimalStyle(buyer?: BuyerProfile): DecimalStyle {
  return buyer?.decimal || 'dot';
}

export function hasBlockingWarnings(flags: CheckFlag[]): boolean {
  return flags.some((f) => f.severity === 'warning');
}

export interface GroupedCheckNote {
  id: CheckFlag['id'];
  title: string;
  message: string;
  fieldKey?: string;
  count: number;
}

/**
 * Collapses repeated informational notes of the same kind onto one line
 * (e.g., "2 lines converted from dozens: 20 DZ = 240 PCS, 30 DZ = 360 PCS").
 */
export function groupCheckNotes(flags: CheckFlag[]): GroupedCheckNote[] {
  const notes = flags.filter((f) => f.severity === 'note');
  const groups = new Map<string, CheckFlag[]>();

  for (const note of notes) {
    const key = `${note.id}::${note.title}`;
    const list = groups.get(key);
    if (list) list.push(note);
    else groups.set(key, [note]);
  }

  const result: GroupedCheckNote[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (group.length === 1) {
      result.push({
        id: first.id,
        title: first.title,
        message: first.message,
        fieldKey: first.fieldKey,
        count: 1,
      });
      continue;
    }

    if (first.id === 'unit_dz_pcs' && first.title === 'Converted from dozens') {
      const items = group.map((n) => n.message.replace(/^Converted\s+/i, '').trim());
      result.push({
        id: first.id,
        title: `${group.length} lines converted from dozens`,
        message: items.join(', '),
        fieldKey: first.fieldKey,
        count: group.length,
      });
      continue;
    }

    result.push({
      id: first.id,
      title: `${group.length} ${first.title.toLowerCase()}s`,
      message: group.map((n) => n.message).join(', '),
      fieldKey: first.fieldKey,
      count: group.length,
    });
  }

  return result;
}

export function checkNotOnPage(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.not_on_page.enabled) return [];
  const flags: CheckFlag[] = [];

  for (const fieldDef of fieldsConfig.header) {
    const gf = ctx.groundedHeader[fieldDef.id];
    if (gf && gf.sourceText && !gf.grounded && !gf.edited) {
      flags.push({
        id: 'not_on_page',
        severity: 'warning',
        title: 'Not found on page',
        message: `${fieldDef.label}: "${gf.sourceText}" was not found on the page.`,
        fieldKey: fieldDef.id,
      });
    }
  }

  ctx.groundedLines.forEach((line, lineIdx) => {
    for (const fieldDef of fieldsConfig.line) {
      const gf = line[fieldDef.id];
      if (gf && gf.sourceText && !gf.grounded && !gf.edited) {
        flags.push({
          id: 'not_on_page',
          severity: 'warning',
          title: 'Not found on page',
          message: `Line ${lineIdx + 1} ${fieldDef.label}: "${gf.sourceText}" was not found on the page.`,
          fieldKey: `line:${lineIdx}:${fieldDef.id}`,
          lineIndex: lineIdx,
        });
      }
    }
  });

  return flags;
}

export function checkRequiredFields(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.required_fields.enabled) return [];
  const flags: CheckFlag[] = [];

  for (const fieldDef of fieldsConfig.header) {
    if (!fieldDef.required) continue;
    const gf = ctx.groundedHeader[fieldDef.id];
    if (!gf || !gf.sourceText.trim()) {
      flags.push({
        id: 'required_fields',
        severity: 'warning',
        title: 'Missing required field',
        message: `${fieldDef.label} is missing from the PO.`,
        fieldKey: fieldDef.id,
      });
    }
  }

  if (ctx.groundedLines.length === 0) {
    flags.push({
      id: 'required_fields',
      severity: 'warning',
      title: 'No line items',
      message: 'No line items were found on the PO.',
    });
    return flags;
  }

  ctx.groundedLines.forEach((line, lineIdx) => {
    for (const fieldDef of fieldsConfig.line) {
      if (!fieldDef.required) continue;
      const gf = line[fieldDef.id];
      if (!gf || !gf.sourceText.trim()) {
        flags.push({
          id: 'required_fields',
          severity: 'warning',
          title: 'Missing required field',
          message: `Line ${lineIdx + 1} is missing ${fieldDef.label}.`,
          fieldKey: `line:${lineIdx}:${fieldDef.id}`,
          lineIndex: lineIdx,
        });
      }
    }
  });

  return flags;
}

export function checkUnknownBuyer(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.unknown_buyer.enabled) return [];
  const buyerName = ctx.groundedHeader.buyer_name?.sourceText.trim();
  if (!buyerName) return [];
  if (!ctx.buyerProfile) {
    return [
      {
        id: 'unknown_buyer',
        severity: 'warning',
        title: 'Unknown buyer',
        message: `Unknown buyer "${buyerName}" — add their date and decimal format in config/buyers.json or confirm values.`,
        fieldKey: 'buyer_name',
      },
    ];
  }
  return [];
}

export function checkLineMath(ctx: CheckContext): CheckFlag[] {
  const cfg = checksConfig.checks.line_math;
  if (!cfg.enabled) return [];
  const decimal = getDecimalStyle(ctx.buyerProfile);
  const flags: CheckFlag[] = [];

  ctx.groundedLines.forEach((line, lineIdx) => {
    const qtyRaw = line.qty?.sourceText;
    const priceRaw = line.unit_price?.sourceText;
    const amtRaw = line.line_amount?.sourceText;
    if (!qtyRaw || !priceRaw || !amtRaw) return;

    const qtyParsed = parseLocaleNumber(qtyRaw, decimal);
    const priceParsed = parseLocaleNumber(priceRaw, decimal);
    const amtParsed = parseLocaleNumber(amtRaw, decimal);

    if (!qtyParsed.ok || !priceParsed.ok || !amtParsed.ok) {
      flags.push({
        id: 'line_math',
        severity: 'warning',
        title: 'Unreadable line numbers',
        message: `Line ${lineIdx + 1}: could not parse numbers (${qtyRaw}, ${priceRaw}, ${amtRaw}).`,
        fieldKey: `line:${lineIdx}:line_amount`,
        lineIndex: lineIdx,
      });
      return;
    }

    const expected = qtyParsed.value * priceParsed.value;
    if (Math.abs(expected - amtParsed.value) > cfg.tolerance) {
      const expectedStr = formatLocaleNumber(expected, decimal, 2);
      flags.push({
        id: 'line_math',
        severity: 'warning',
        title: 'Line math mismatch',
        message: `Line ${lineIdx + 1}: ${qtyRaw} x ${priceRaw} = ${expectedStr} but the PO says ${amtRaw}`,
        fieldKey: `line:${lineIdx}:line_amount`,
        lineIndex: lineIdx,
      });
    }
  });

  return flags;
}

export function checkPoTotal(ctx: CheckContext): CheckFlag[] {
  const cfg = checksConfig.checks.po_total;
  if (!cfg.enabled) return [];
  const totalRaw = ctx.groundedHeader.total_amount?.sourceText;
  if (!totalRaw || ctx.groundedLines.length === 0) return [];

  const decimal = getDecimalStyle(ctx.buyerProfile);
  const totalParsed = parseLocaleNumber(totalRaw, decimal);
  if (!totalParsed.ok) {
    return [
      {
        id: 'po_total',
        severity: 'warning',
        title: 'Unreadable PO total',
        message: `PO Total "${totalRaw}" could not be read as a number.`,
        fieldKey: 'total_amount',
      },
    ];
  }

  let sum = 0;
  for (const line of ctx.groundedLines) {
    const amtRaw = line.line_amount?.sourceText;
    if (!amtRaw) return [];
    const parsed = parseLocaleNumber(amtRaw, decimal);
    if (!parsed.ok) return [];
    sum += parsed.value;
  }

  if (Math.abs(sum - totalParsed.value) > cfg.tolerance) {
    const sumStr = formatLocaleNumber(sum, decimal, 2);
    return [
      {
        id: 'po_total',
        severity: 'warning',
        title: 'PO total mismatch',
        message: `Lines add up to ${sumStr} but the PO total says ${totalRaw}`,
        fieldKey: 'total_amount',
      },
    ];
  }

  return [];
}

export function checkUnitDzPcs(ctx: CheckContext): CheckFlag[] {
  const cfg = checksConfig.checks.unit_dz_pcs;
  if (!cfg.enabled) return [];
  const decimal = getDecimalStyle(ctx.buyerProfile);
  const targetUnit = fieldsConfig.register_unit || 'PCS';
  const buyerName = ctx.groundedHeader.buyer_name?.sourceText?.trim().toLowerCase() || '';
  const flags: CheckFlag[] = [];

  ctx.groundedLines.forEach((line, lineIdx) => {
    const unitRaw = line.unit?.sourceText;
    const qtyRaw = line.qty?.sourceText;
    if (!qtyRaw) return;

    if (!unitRaw || !unitRaw.trim()) {
      flags.push({
        id: 'unit_dz_pcs',
        severity: 'warning',
        title: 'Missing unit',
        message: `Line ${lineIdx + 1}: unit is missing — confirm whether quantity ${qtyRaw} is PCS or DZ.`,
        fieldKey: `line:${lineIdx}:unit`,
        lineIndex: lineIdx,
      });
      return;
    }

    const norm = normaliseUnit(unitRaw);
    if (norm !== 'PCS' && norm !== 'DZ') {
      flags.push({
        id: 'unit_dz_pcs',
        severity: 'warning',
        title: 'Unrecognised unit',
        message: `Line ${lineIdx + 1}: unit "${unitRaw}" is not PCS or DZ — confirm quantity in ${targetUnit}.`,
        fieldKey: `line:${lineIdx}:unit`,
        lineIndex: lineIdx,
      });
      return;
    }

    const qtyParsed = parseLocaleNumber(qtyRaw, decimal);
    if (!qtyParsed.ok) return;

    const conv = convertToRegisterQty(qtyParsed.value, unitRaw, cfg.pcs_per_dz);
    if (conv.convertedFromDz) {
      const pcsStr = formatLocaleNumber(conv.qtyPcs, 'dot', 0);
      flags.push({
        id: 'unit_dz_pcs',
        severity: 'note',
        title: 'Converted from dozens',
        message: `Converted ${qtyRaw} DZ = ${pcsStr} ${targetUnit}`,
        fieldKey: `line:${lineIdx}:unit`,
        lineIndex: lineIdx,
      });
      return;
    }

    // Detect PCS unit printed at per-dozen price against baseline history
    if (norm === 'PCS' && ctx.registerLookup && line.style_code?.sourceText && line.unit_price?.sourceText) {
      const style = line.style_code.sourceText.trim().toLowerCase();
      const priceParsed = parseLocaleNumber(line.unit_price.sourceText, decimal);
      const prev =
        ctx.registerLookup.lastPrices.get(`${buyerName}::${style}`) ||
        ctx.registerLookup.lastPrices.get(`*::${style}`);
      if (priceParsed.ok && prev && prev.unitPricePcs > 0) {
        const ratio = priceParsed.value / prev.unitPricePcs;
        if (ratio >= cfg.pcs_per_dz * 0.85 && ratio <= cfg.pcs_per_dz * 1.15) {
          const prevStr = formatLocaleNumber(prev.unitPricePcs, decimal, 2);
          flags.push({
            id: 'unit_dz_pcs',
            severity: 'warning',
            title: 'Possible unit mismatch (PCS vs DZ)',
            message: `Line ${lineIdx + 1} prints ${qtyRaw} PCS at ${line.unit_price.sourceText}, matching the per-dozen price (${cfg.pcs_per_dz}x last PCS price ${prevStr}). Confirm PCS vs DZ`,
            fieldKey: `line:${lineIdx}:unit`,
            lineIndex: lineIdx,
          });
        }
      }
    }
  });

  return flags;
}

export function checkDateAmbiguous(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.date_ambiguous.enabled) return [];
  const flags: CheckFlag[] = [];
  const dateFields = fieldsConfig.header.filter((f) => f.type === 'date');

  for (const def of dateFields) {
    const raw = ctx.groundedHeader[def.id]?.sourceText;
    if (!raw) continue;
    const parsed = parseLocaleDate(raw, ctx.buyerProfile);

    if (parsed.ambiguous) {
      if (!parsed.ok || !ctx.buyerProfile) {
        flags.push({
          id: 'date_ambiguous',
          severity: 'warning',
          title: 'Ambiguous date',
          message: `${raw}: day and month are both 12 or less and the buyer date order is unknown. Please confirm`,
          fieldKey: def.id,
        });
      } else {
        const fmt = ctx.buyerProfile.date_order === 'MDY' ? 'MM/DD' : 'DD/MM';
        flags.push({
          id: 'date_ambiguous',
          severity: 'note',
          title: 'Date format note',
          message: `Read as ${parsed.display} (this buyer writes ${fmt})`,
          fieldKey: def.id,
        });
      }
    } else if (!parsed.ok) {
      flags.push({
        id: 'date_ambiguous',
        severity: 'warning',
        title: 'Unreadable date',
        message: `${def.label} "${raw}" could not be parsed as a date.`,
        fieldKey: def.id,
      });
    }
  }

  return flags;
}

export function checkShipAfterPo(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.ship_after_po.enabled) return [];
  const poRaw = ctx.groundedHeader.po_date?.sourceText;
  const shipRaw = ctx.groundedHeader.ship_date?.sourceText;
  if (!poRaw || !shipRaw) return [];

  const poParsed = parseLocaleDate(poRaw, ctx.buyerProfile);
  const shipParsed = parseLocaleDate(shipRaw, ctx.buyerProfile);
  if (!poParsed.ok || !shipParsed.ok || !poParsed.iso || !shipParsed.iso) return [];

  if (shipParsed.iso < poParsed.iso) {
    return [
      {
        id: 'ship_after_po',
        severity: 'warning',
        title: 'Ship date before PO date',
        message: `Ship Date (${shipRaw}) is before PO Date (${poRaw}).`,
        fieldKey: 'ship_date',
      },
    ];
  }
  return [];
}

export function checkDuplicatePo(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.duplicate_po.enabled) return [];
  const poRaw = ctx.groundedHeader.po_number?.sourceText?.trim();
  if (!poRaw || !ctx.registerLookup) return [];

  const existingRow = ctx.registerLookup.existingPoNumbers.get(poRaw.toUpperCase());
  if (existingRow !== undefined) {
    return [
      {
        id: 'duplicate_po',
        severity: 'warning',
        title: 'Duplicate PO number',
        message: `PO ${poRaw} is already in your register (row ${existingRow})`,
        fieldKey: 'po_number',
      },
    ];
  }
  return [];
}

export function checkPriceJump(ctx: CheckContext): CheckFlag[] {
  const cfg = checksConfig.checks.price_jump;
  if (!cfg.enabled || !ctx.registerLookup) return [];

  const decimal = getDecimalStyle(ctx.buyerProfile);
  const buyerName = ctx.groundedHeader.buyer_name?.sourceText?.trim().toLowerCase() || '';
  const pcsPerDz = checksConfig.checks.unit_dz_pcs.pcs_per_dz;
  const flags: CheckFlag[] = [];

  ctx.groundedLines.forEach((line, lineIdx) => {
    const style = line.style_code?.sourceText?.trim().toLowerCase();
    const priceRaw = line.unit_price?.sourceText?.trim();
    const unitRaw = line.unit?.sourceText?.trim();
    if (!style || !priceRaw) return;

    const parsed = parseLocaleNumber(priceRaw, decimal);
    if (!parsed.ok) return;

    const { convertedFromDz } = convertToRegisterQty(1, unitRaw, pcsPerDz);
    const currentPricePcs = convertedFromDz ? parsed.value / pcsPerDz : parsed.value;

    const prev =
      ctx.registerLookup!.lastPrices.get(`${buyerName}::${style}`) ||
      ctx.registerLookup!.lastPrices.get(`*::${style}`);
    if (!prev || prev.unitPricePcs <= 0) return;

    const pct = ((currentPricePcs - prev.unitPricePcs) / prev.unitPricePcs) * 100;
    if (Math.abs(pct) > cfg.max_change_pct) {
      const dir = pct > 0 ? 'above' : 'below';
      const roundedPct = Math.round(Math.abs(pct));
      const prevStr = formatLocaleNumber(prev.unitPricePcs, decimal, 2);
      flags.push({
        id: 'price_jump',
        severity: 'warning',
        title: `Price ${dir} last order`,
        message: `Unit price ${priceRaw} is ${roundedPct}% ${dir} the last order (${prevStr})`,
        fieldKey: `line:${lineIdx}:unit_price`,
        lineIndex: lineIdx,
      });
    }
  });

  return flags;
}

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function checkGstinFormat(ctx: CheckContext): CheckFlag[] {
  if (!checksConfig.checks.gstin_format.enabled) return [];
  const gstinRaw = ctx.groundedHeader.buyer_gstin?.sourceText?.trim();

  if (!gstinRaw) {
    if (ctx.buyerProfile?.country === 'IN') {
      return [
        {
          id: 'gstin_format',
          severity: 'warning',
          title: 'Missing buyer GSTIN',
          message: `Buyer GSTIN is missing for Indian domestic buyer ${ctx.buyerProfile.name}.`,
          fieldKey: 'buyer_gstin',
        },
      ];
    }
    return [];
  }

  const normalised = gstinRaw.toUpperCase().replace(/\s+/g, '');
  if (normalised.length !== 15 || !GSTIN_PATTERN.test(normalised)) {
    return [
      {
        id: 'gstin_format',
        severity: 'warning',
        title: 'Invalid GSTIN format',
        message: `Buyer GSTIN "${gstinRaw}" is invalid (expected 15-character GSTIN format).`,
        fieldKey: 'buyer_gstin',
      },
    ];
  }
  return [];
}

export function runAllChecks(params: {
  groundedHeader: Record<string, GroundedField>;
  groundedLines: Array<Record<string, GroundedField>>;
  registerLookup?: RegisterLookup;
}): CheckFlag[] {
  const buyerName = params.groundedHeader.buyer_name?.sourceText;
  const buyerProfile = findBuyerProfile(buyerName);

  const ctx: CheckContext = {
    groundedHeader: params.groundedHeader,
    groundedLines: params.groundedLines,
    registerLookup: params.registerLookup,
    buyerProfile,
  };

  return [
    ...checkNotOnPage(ctx),
    ...checkRequiredFields(ctx),
    ...checkUnknownBuyer(ctx),
    ...checkLineMath(ctx),
    ...checkPoTotal(ctx),
    ...checkUnitDzPcs(ctx),
    ...checkDateAmbiguous(ctx),
    ...checkShipAfterPo(ctx),
    ...checkDuplicatePo(ctx),
    ...checkPriceJump(ctx),
    ...checkGstinFormat(ctx),
  ];
}
