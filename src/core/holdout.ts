import {
  INDIAN_PORTS,
  SUPPLIER_ADDRESS,
  SUPPLIER_GSTIN,
  SUPPLIER_NAME,
  renderSamplePdfBytes,
  type GeneratedSample,
  type SampleGroundTruth,
  type SampleLineSpec,
} from './samples';
import type { RegisterLookup } from './types';

export const HOLDOUT_SEED = 20261211;

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDotNumber(n: number): string {
  const [intPart, decPart] = n.toFixed(2).split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${withCommas}.${decPart}`;
}

function formatCommaNumber(n: number): string {
  const [intPart, decPart] = n.toFixed(2).split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withDots},${decPart}`;
}

function formatIntDot(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatIntComma(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

interface HoldoutCatalogItem {
  style: string;
  desc: string;
  basePrice: number;
}

const HOLDOUT_CATALOG: HoldoutCatalogItem[] = [
  { style: 'HX-5101', desc: 'Ribbed Henley Pullover', basePrice: 12.4 },
  { style: 'HX-5104', desc: 'Brushed Twill Overshirt', basePrice: 21.6 },
  { style: 'HX-5109', desc: 'Slub Jersey Crew', basePrice: 8.2 },
  { style: 'NX-8203', desc: 'Combed Wool Sweater', basePrice: 31.4 },
  { style: 'NX-8207', desc: 'Organic Poplin Tunic', basePrice: 16.8 },
  { style: 'KX-3302', desc: 'Waxed Cotton Chore Coat', basePrice: 18.5 },
  { style: 'KX-3306', desc: 'Herringbone Trouser', basePrice: 22.4 },
  { style: 'SX-6401', desc: 'Khadi Cotton Bandi', basePrice: 680.0 },
  { style: 'SX-6405', desc: 'Block Print Kurta Set', basePrice: 840.0 },
];

export function getHoldoutBaselineLookup(): RegisterLookup {
  const existingPoNumbers = new Map<string, number>([
    ['HO-9001', 2],
    ['HO-9002', 3],
  ]);
  const lastPrices = new Map<
    string,
    { unitPricePcs: number; rawPrice: number; poNumber: string; row: number }
  >([
    [
      'harbor lane apparel inc.::hx-5101',
      { unitPricePcs: 12.4, rawPrice: 12.4, poNumber: 'HO-9001', row: 2 },
    ],
    [
      'kestrel & finch ltd::kx-3302',
      { unitPricePcs: 18.5, rawPrice: 18.5, poNumber: 'HO-9002', row: 3 },
    ],
  ]);

  return {
    existingPoNumbers,
    lastPrices,
    existingRowCount: 2,
    sheetName: 'Order Register',
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function buildHoldoutSpecs(): SampleGroundTruth[] {
  const rng = mulberry32(HOLDOUT_SEED);
  const specs: SampleGroundTruth[] = [];

  const usPods = ['Los Angeles CA', 'Newark NJ'] as const;

  // 1. Harbor Lane Apparel Inc. (US, DZ + PCS mix, unambiguous July/Aug 2027 dates)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const pod = pick(rng, usPods);
    const poDay = randInt(rng, 14, 24);
    const shipDay = randInt(rng, 15, 28);
    const units: Array<'DZ' | 'PCS'> = ['DZ', 'DZ', 'PCS'];
    const lines: SampleLineSpec[] = [];
    let total = 0;

    units.forEach((unit, idx) => {
      const cat = HOLDOUT_CATALOG[idx];
      const qty = unit === 'DZ' ? randInt(rng, 18, 45) : randInt(rng, 110, 260);
      const unitPrice =
        unit === 'DZ' ? Number((cat.basePrice * 12).toFixed(2)) : cat.basePrice;
      const amt = Number((qty * unitPrice).toFixed(2));
      total = Number((total + amt).toFixed(2));
      lines.push({
        style_code: cat.style,
        description: cat.desc,
        qty: formatIntDot(qty),
        unit,
        unit_price: formatDotNumber(unitPrice),
        line_amount: formatDotNumber(amt),
      });
    });

    specs.push({
      id: 'holdout-1',
      fileName: 'HO-9101_HarborLane.pdf',
      buyerKey: 'US',
      layoutVariant: 'US-Boxed-Modern',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9101',
        buyer_name: 'Harbor Lane Apparel Inc.',
        po_date: `07/${poDay}/2027`,
        ship_date: `08/${shipDay}/2027`,
        currency: 'USD',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: pod,
        payment_terms: 'Net 45 Days',
        total_amount: formatDotNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: 'needs_review',
    });
  }

  // 2. Nordwerk Textil GmbH (DE, comma decimal, clean)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const poDay = randInt(rng, 14, 25);
    const shipDay = randInt(rng, 14, 28);
    const lineCount = 2;
    const lines: SampleLineSpec[] = [];
    let total = 0;

    for (let i = 0; i < lineCount; i++) {
      const cat = HOLDOUT_CATALOG[3 + i];
      const qty = randInt(rng, 95, 240);
      const amt = Number((qty * cat.basePrice).toFixed(2));
      total = Number((total + amt).toFixed(2));
      lines.push({
        style_code: cat.style,
        description: cat.desc,
        qty: formatIntComma(qty),
        unit: 'PCS',
        unit_price: formatCommaNumber(cat.basePrice),
        line_amount: formatCommaNumber(amt),
      });
    }

    specs.push({
      id: 'holdout-2',
      fileName: 'HO-9102_Nordwerk.pdf',
      buyerKey: 'DE',
      layoutVariant: 'DE-DIN-Formal',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9102',
        buyer_name: 'Nordwerk Textil GmbH',
        po_date: `${poDay}.07.2027`,
        ship_date: `${shipDay}.08.2027`,
        currency: 'EUR',
        incoterm: 'CIF',
        port_of_loading: pol,
        port_of_discharge: 'Hamburg',
        payment_terms: 'LC 60 Days',
        total_amount: formatCommaNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 3. Kestrel & Finch Ltd (GB, clean, KX-3302 within 4% of baseline 18.50)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const poDay = randInt(rng, 14, 26);
    const shipDay = randInt(rng, 15, 28);
    const q1 = randInt(rng, 140, 320);
    const p1 = 19.2;
    const a1 = Number((q1 * p1).toFixed(2));
    const q2 = randInt(rng, 110, 250);
    const p2 = 22.4;
    const a2 = Number((q2 * p2).toFixed(2));
    const total = Number((a1 + a2).toFixed(2));

    specs.push({
      id: 'holdout-3',
      fileName: 'HO-9103_KestrelFinch.pdf',
      buyerKey: 'GB',
      layoutVariant: 'GB-Ruled-Classic',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9103',
        buyer_name: 'Kestrel & Finch Ltd',
        po_date: `${poDay}/07/2027`,
        ship_date: `${shipDay}/08/2027`,
        currency: 'GBP',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: 'Felixstowe',
        payment_terms: 'TT 30 Days',
        total_amount: formatDotNumber(total),
      },
      lines: [
        {
          style_code: 'KX-3302',
          description: 'Waxed Cotton Chore Coat',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
        {
          style_code: 'KX-3306',
          description: 'Herringbone Trouser',
          qty: formatIntDot(q2),
          unit: 'PCS',
          unit_price: formatDotNumber(p2),
          line_amount: formatDotNumber(a2),
        },
      ],
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 4. Saptagiri Retail Pvt Ltd (IN domestic, clean)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const poDay = randInt(rng, 14, 26);
    const shipDay = randInt(rng, 15, 28);
    const q1 = randInt(rng, 130, 260);
    const p1 = 680.0;
    const a1 = Number((q1 * p1).toFixed(2));
    const q2 = randInt(rng, 90, 210);
    const p2 = 840.0;
    const a2 = Number((q2 * p2).toFixed(2));
    const total = Number((a1 + a2).toFixed(2));

    specs.push({
      id: 'holdout-4',
      fileName: 'HO-9104_Saptagiri.pdf',
      buyerKey: 'IN',
      layoutVariant: 'IN-Domestic-GST',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
        gstin: SUPPLIER_GSTIN,
      },
      header: {
        po_number: 'HO-9104',
        buyer_name: 'Saptagiri Retail Pvt Ltd',
        po_date: `${poDay}/07/2027`,
        ship_date: `${shipDay}/08/2027`,
        currency: 'INR',
        incoterm: 'Ex-Works',
        port_of_loading: pol,
        payment_terms: 'NEFT 30 Days',
        buyer_gstin: '29AABCS1429B1Z5',
        total_amount: formatDotNumber(total),
      },
      lines: [
        {
          style_code: 'SX-6401',
          description: 'Khadi Cotton Bandi',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
        {
          style_code: 'SX-6405',
          description: 'Block Print Kurta Set',
          qty: formatIntDot(q2),
          unit: 'PCS',
          unit_price: formatDotNumber(p2),
          line_amount: formatDotNumber(a2),
        },
      ],
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 5. Harbor Lane Apparel Inc. (US, PCS only, clean)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const pod = pick(rng, usPods);
    const poDay = randInt(rng, 14, 24);
    const shipDay = randInt(rng, 16, 28);
    const q1 = randInt(rng, 160, 340);
    const p1 = 8.2;
    const a1 = Number((q1 * p1).toFixed(2));

    specs.push({
      id: 'holdout-5',
      fileName: 'HO-9105_HarborLane.pdf',
      buyerKey: 'US',
      layoutVariant: 'US-Boxed-Modern',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9105',
        buyer_name: 'Harbor Lane Apparel Inc.',
        po_date: `08/${poDay}/2027`,
        ship_date: `09/${shipDay}/2027`,
        currency: 'USD',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: pod,
        payment_terms: 'Net 45 Days',
        total_amount: formatDotNumber(a1),
      },
      lines: [
        {
          style_code: 'HX-5109',
          description: 'Slub Jersey Crew',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
      ],
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 6. Nordwerk Textil GmbH (DE, comma decimal, clean)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const poDay = randInt(rng, 15, 26);
    const shipDay = randInt(rng, 16, 29);
    const q1 = randInt(rng, 110, 290);
    const p1 = 31.4;
    const a1 = Number((q1 * p1).toFixed(2));

    specs.push({
      id: 'holdout-6',
      fileName: 'HO-9106_Nordwerk.pdf',
      buyerKey: 'DE',
      layoutVariant: 'DE-DIN-Formal',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9106',
        buyer_name: 'Nordwerk Textil GmbH',
        po_date: `${poDay}.08.2027`,
        ship_date: `${shipDay}.09.2027`,
        currency: 'EUR',
        incoterm: 'CIF',
        port_of_loading: pol,
        port_of_discharge: 'Hamburg',
        payment_terms: 'LC 60 Days',
        total_amount: formatCommaNumber(a1),
      },
      lines: [
        {
          style_code: 'NX-8203',
          description: 'Combed Wool Sweater',
          qty: formatIntComma(q1),
          unit: 'PCS',
          unit_price: formatCommaNumber(p1),
          line_amount: formatCommaNumber(a1),
        },
      ],
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 7. Saptagiri Retail Pvt Ltd (IN domestic, clean)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const poDay = randInt(rng, 14, 25);
    const shipDay = randInt(rng, 16, 28);
    const q1 = randInt(rng, 150, 310);
    const p1 = 680.0;
    const a1 = Number((q1 * p1).toFixed(2));

    specs.push({
      id: 'holdout-7',
      fileName: 'HO-9107_Saptagiri.pdf',
      buyerKey: 'IN',
      layoutVariant: 'IN-Domestic-GST',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
        gstin: SUPPLIER_GSTIN,
      },
      header: {
        po_number: 'HO-9107',
        buyer_name: 'Saptagiri Retail Pvt Ltd',
        po_date: `${poDay}/08/2027`,
        ship_date: `${shipDay}/09/2027`,
        currency: 'INR',
        incoterm: 'Ex-Works',
        port_of_loading: pol,
        payment_terms: 'NEFT 30 Days',
        buyer_gstin: '29AABCS1429B1Z5',
        total_amount: formatDotNumber(a1),
      },
      lines: [
        {
          style_code: 'SX-6401',
          description: 'Khadi Cotton Bandi',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
      ],
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  }

  // 8. Planted Mistake 1: line_math (Harbor Lane Apparel Inc., PCS lines, line 2 wrong total)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const pod = pick(rng, usPods);
    // Line 1: 100 * 12.40 = 1,240.00; Line 2: 40 * 54.00 = 2,160.00 (printed 2,460.00)
    // PO Total matches sum of printed line amounts = 3,700.00 so only line_math flags
    specs.push({
      id: 'holdout-8',
      fileName: 'HO-9108_LineMathError.pdf',
      buyerKey: 'US',
      layoutVariant: 'US-Boxed-Modern',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9108',
        buyer_name: 'Harbor Lane Apparel Inc.',
        po_date: '09/16/2027',
        ship_date: '10/22/2027',
        currency: 'USD',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: pod,
        payment_terms: 'Net 45 Days',
        total_amount: '3,700.00',
      },
      lines: [
        {
          style_code: 'HX-5101',
          description: 'Ribbed Henley Pullover',
          qty: '100',
          unit: 'PCS',
          unit_price: '12.40',
          line_amount: '1,240.00',
        },
        {
          style_code: 'HX-5104',
          description: 'Brushed Twill Overshirt',
          qty: '40',
          unit: 'PCS',
          unit_price: '54.00',
          line_amount: '2,460.00',
        },
      ],
      plantedMistake: {
        checkId: 'line_math',
        description: 'Line 2: 40 x 54.00 = 2,160.00 but PO prints 2,460.00',
      },
      expectedStatus: 'needs_review',
    });
  }

  // 9. Planted Mistake 2: date_ambiguous for unknown buyer ("Cairn & Loom Trading Co.")
  {
    const pol = pick(rng, INDIAN_PORTS);
    const pod = pick(rng, usPods);
    const q1 = randInt(rng, 180, 320);
    const p1 = 8.2;
    const a1 = Number((q1 * p1).toFixed(2));

    specs.push({
      id: 'holdout-9',
      fileName: 'HO-9109_AmbiguousDate.pdf',
      buyerKey: 'UNKNOWN',
      layoutVariant: 'US-Boxed-Modern',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9109',
        buyer_name: 'Cairn & Loom Trading Co.',
        po_date: '06/07/2027',
        ship_date: '18/10/2027',
        currency: 'USD',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: pod,
        payment_terms: 'Net 30 Days',
        total_amount: formatDotNumber(a1),
      },
      lines: [
        {
          style_code: 'HX-5109',
          description: 'Slub Jersey Crew',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
      ],
      plantedMistake: {
        checkId: 'date_ambiguous',
        description: 'Date 06/07/2027 is ambiguous for an unknown-format buyer',
      },
      expectedStatus: 'needs_review',
    });
  }

  // 10. Planted Mistake 3: price_jump (Kestrel & Finch Ltd, KX-3302 at 24.00 vs baseline 18.50, +30%)
  {
    const pol = pick(rng, INDIAN_PORTS);
    const q1 = 220;
    const p1 = 24.0;
    const a1 = Number((q1 * p1).toFixed(2));

    specs.push({
      id: 'holdout-10',
      fileName: 'HO-9110_PriceJump.pdf',
      buyerKey: 'GB',
      layoutVariant: 'GB-Ruled-Classic',
      supplier: { name: SUPPLIER_NAME, address: SUPPLIER_ADDRESS },
      header: {
        po_number: 'HO-9110',
        buyer_name: 'Kestrel & Finch Ltd',
        po_date: '19/09/2027',
        ship_date: '27/10/2027',
        currency: 'GBP',
        incoterm: 'FOB',
        port_of_loading: pol,
        port_of_discharge: 'Felixstowe',
        payment_terms: 'TT 30 Days',
        total_amount: formatDotNumber(a1),
      },
      lines: [
        {
          style_code: 'KX-3302',
          description: 'Waxed Cotton Chore Coat',
          qty: formatIntDot(q1),
          unit: 'PCS',
          unit_price: formatDotNumber(p1),
          line_amount: formatDotNumber(a1),
        },
      ],
      plantedMistake: {
        checkId: 'price_jump',
        description: 'Unit price 24.00 is 30% above last order (18.50)',
      },
      expectedStatus: 'needs_review',
    });
  }

  return specs;
}

export function generateHoldoutFixtures(): GeneratedSample[] {
  const specs = buildHoldoutSpecs();
  return specs.map((groundTruth) => ({
    groundTruth,
    pdfBytes: renderSamplePdfBytes(groundTruth),
  }));
}
