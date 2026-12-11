import { jsPDF } from 'jspdf';
import type { CheckId, RegisterLookup } from './types';

export const SUPPLIER_NAME = 'Kaveri Knit Exports Pvt Ltd';
export const SUPPLIER_ADDRESS = 'Peenya Industrial Area, Bengaluru 560058';
export const SUPPLIER_GSTIN = '29AABCK8104M1Z2';

export const INDIAN_PORTS = [
  'Chennai',
  'Nhava Sheva (JNPT)',
  'Tuticorin',
  'ICD Whitefield Bengaluru',
] as const;

export interface SampleLineSpec {
  style_code: string;
  description: string;
  qty: string;
  unit: string;
  unit_price: string;
  line_amount: string;
}

export interface SampleHeaderSpec {
  po_number: string;
  buyer_name: string;
  po_date: string;
  ship_date?: string;
  currency: string;
  incoterm: string;
  port_of_loading: string;
  port_of_discharge?: string;
  payment_terms: string;
  buyer_gstin?: string;
  total_amount: string;
}

export interface SampleGroundTruth {
  id: string;
  fileName: string;
  buyerKey: 'US' | 'DE' | 'GB' | 'IN' | 'UNKNOWN';
  layoutVariant: string;
  supplier: {
    name: string;
    address: string;
    gstin?: string;
  };
  header: SampleHeaderSpec;
  lines: SampleLineSpec[];
  plantedMistake: {
    checkId: CheckId;
    description: string;
  } | null;
  expectedStatus: 'checked' | 'needs_review';
}

export interface GeneratedSample {
  groundTruth: SampleGroundTruth;
  pdfBytes: Uint8Array;
}

export interface BaselineRegisterSeedRow {
  poNumber: string;
  buyerName: string;
  poDate: string;
  shipDate: string;
  currency: string;
  portOfLoading: string;
  portOfDischarge: string;
  styleCode: string;
  description: string;
  qty: number;
  unit: string;
  qtyPcs: number;
  unitPrice: number;
  lineAmount: number;
  totalAmount: number;
  source: string;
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

interface CatalogItem {
  style: string;
  desc: string;
  usdPrice: number;
}

const STYLE_CATALOG: CatalogItem[] = [
  { style: 'ST-4471', desc: 'Organic Cotton Crew Tee', usdPrice: 6.5 },
  { style: 'ST-4472', desc: 'Combed Pique Polo Shirt', usdPrice: 11.2 },
  { style: 'ST-4475', desc: 'Brushed Fleece Pullover', usdPrice: 16.4 },
  { style: 'ST-4480', desc: 'Stretch Chino Trouser', usdPrice: 19.8 },
  { style: 'ST-4484', desc: 'Washed Oxford Long Sleeve', usdPrice: 14.5 },
  { style: 'ST-4490', desc: 'Linen Blend Camp Shirt', usdPrice: 13.75 },
  { style: 'KF-2041', desc: 'Heavy Jersey Henley', usdPrice: 3.36 },
  { style: 'KF-2045', desc: 'Twill Overshirt Jacket', usdPrice: 24.0 },
  { style: 'NW-7710', desc: 'Merino Knit Cardigan', usdPrice: 28.5 },
  { style: 'NW-7714', desc: 'Poplin Dress Shirt', usdPrice: 15.6 },
  { style: 'SG-9102', desc: 'Handloom Cotton Kurta', usdPrice: 420.0 },
  { style: 'SG-9108', desc: 'Indigo Block Print Tunic', usdPrice: 540.0 },
];

export const SAMPLE_BASELINE_ROWS: BaselineRegisterSeedRow[] = [
  {
    poNumber: 'PO-8812',
    buyerName: 'Harbor Lane Apparel Inc.',
    poDate: '2027-01-14',
    shipDate: '2027-02-20',
    currency: 'USD',
    portOfLoading: 'Chennai',
    portOfDischarge: 'Newark NJ',
    styleCode: 'ST-4471',
    description: 'Organic Cotton Crew Tee',
    qty: 400,
    unit: 'PCS',
    qtyPcs: 400,
    unitPrice: 6.5,
    lineAmount: 2600.0,
    totalAmount: 2600.0,
    source: 'PO-8812.pdf (p.1)',
  },
  {
    poNumber: 'PO-8790',
    buyerName: 'Kestrel & Finch Ltd',
    poDate: '2027-01-18',
    shipDate: '2027-02-26',
    currency: 'GBP',
    portOfLoading: 'Nhava Sheva (JNPT)',
    portOfDischarge: 'Felixstowe',
    styleCode: 'KF-2041',
    description: 'Heavy Jersey Henley',
    qty: 500,
    unit: 'PCS',
    qtyPcs: 500,
    unitPrice: 3.36,
    lineAmount: 1680.0,
    totalAmount: 1680.0,
    source: 'KF-PO-8790.pdf (p.1)',
  },
  {
    poNumber: 'PO-8795',
    buyerName: 'Nordwerk Textil GmbH',
    poDate: '2027-01-20',
    shipDate: '2027-03-01',
    currency: 'EUR',
    portOfLoading: 'Tuticorin',
    portOfDischarge: 'Hamburg',
    styleCode: 'NW-7710',
    description: 'Merino Knit Cardigan',
    qty: 200,
    unit: 'PCS',
    qtyPcs: 200,
    unitPrice: 28.5,
    lineAmount: 5700.0,
    totalAmount: 5700.0,
    source: 'NW-PO-8795.pdf (p.1)',
  },
  {
    poNumber: 'PO-8801',
    buyerName: 'Saptagiri Retail Pvt Ltd',
    poDate: '2027-01-22',
    shipDate: '2027-02-25',
    currency: 'INR',
    portOfLoading: 'ICD Whitefield Bengaluru',
    portOfDischarge: '',
    styleCode: 'SG-9102',
    description: 'Handloom Cotton Kurta',
    qty: 300,
    unit: 'PCS',
    qtyPcs: 300,
    unitPrice: 420.0,
    lineAmount: 126000.0,
    totalAmount: 126000.0,
    source: 'SG-PO-8801.pdf (p.1)',
  },
];

export function getSampleBaselineLookup(): RegisterLookup {
  const existingPoNumbers = new Map<string, number>();
  const lastPrices = new Map<
    string,
    { unitPricePcs: number; rawPrice: number; poNumber: string; row: number }
  >();

  SAMPLE_BASELINE_ROWS.forEach((row, idx) => {
    const excelRow = idx + 2; // row 1 is header
    existingPoNumbers.set(row.poNumber.toUpperCase(), excelRow);
    const key = `${row.buyerName.toLowerCase()}::${row.styleCode.toLowerCase()}`;
    lastPrices.set(key, {
      unitPricePcs: row.unitPrice,
      rawPrice: row.unitPrice,
      poNumber: row.poNumber,
      row: excelRow,
    });
  });

  return {
    existingPoNumbers,
    lastPrices,
    existingRowCount: SAMPLE_BASELINE_ROWS.length,
    sheetName: 'Order Register',
  };
}

function buildSpecs(): SampleGroundTruth[] {
  const specs: SampleGroundTruth[] = [];

  // Harbor Lane Apparel Inc. (US: MM/DD/YYYY, dot decimal, DZ on most lines, PCS on a few, Indian Port of Loading, US Port of Discharge)
  const usBuyers: Array<{
    po: string;
    poDate: string;
    shipDate: string;
    pol: string;
    pod: string;
    units: Array<'DZ' | 'PCS'>;
  }> = [
    {
      po: 'HL-2701',
      poDate: '03/04/2027', // Both <= 12 -> triggers date_ambiguous ("this buyer writes MM/DD, so 4 Mar 2027")
      shipDate: '04/18/2027',
      pol: 'Chennai',
      pod: 'Newark NJ',
      units: ['DZ', 'DZ'],
    },
    {
      po: 'HL-2702',
      poDate: '02/18/2027',
      shipDate: '03/28/2027',
      pol: 'Nhava Sheva (JNPT)',
      pod: 'Los Angeles CA',
      units: ['DZ', 'DZ', 'DZ', 'PCS'],
    },
    {
      po: 'HL-2703',
      poDate: '03/14/2027',
      shipDate: '04/20/2027',
      pol: 'Tuticorin',
      pod: 'Newark NJ',
      units: ['PCS'],
    },
    {
      po: 'HL-2704',
      poDate: '03/19/2027',
      shipDate: '04/25/2027',
      pol: 'ICD Whitefield Bengaluru',
      pod: 'Newark NJ',
      units: ['DZ', 'DZ', 'DZ', 'DZ', 'PCS'],
    },
    {
      po: 'HL-2705',
      poDate: '04/16/2027',
      shipDate: '05/22/2027',
      pol: 'Chennai',
      pod: 'Los Angeles CA',
      units: ['DZ', 'DZ', 'PCS'],
    },
    {
      po: 'HL-2706',
      poDate: '04/21/2027',
      shipDate: '05/29/2027',
      pol: 'Nhava Sheva (JNPT)',
      pod: 'Los Angeles CA',
      units: ['DZ', 'DZ', 'DZ', 'DZ', 'PCS', 'PCS'],
    },
  ];

  usBuyers.forEach((item, idx) => {
    const lines: SampleLineSpec[] = [];
    let total = 0;
    for (let l = 0; l < item.units.length; l++) {
      const cat = STYLE_CATALOG[(idx + l) % 6];
      const unit = item.units[l];
      const qty = unit === 'DZ' ? 20 + l * 10 + idx * 5 : 120 + l * 40 + idx * 10;
      const unitPrice =
        unit === 'DZ'
          ? Number((cat.usdPrice * 12).toFixed(2))
          : Number(cat.usdPrice.toFixed(2));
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
    }
    const hasDz = item.units.includes('DZ');
    const isAmbiguousDate = item.poDate === '03/04/2027';
    specs.push({
      id: `sample-${specs.length + 1}`,
      fileName: `${item.po}_HarborLane.pdf`,
      buyerKey: 'US',
      layoutVariant: 'US-Boxed-Modern',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
      },
      header: {
        po_number: item.po,
        buyer_name: 'Harbor Lane Apparel Inc.',
        po_date: item.poDate,
        ship_date: item.shipDate,
        currency: 'USD',
        incoterm: 'FOB',
        port_of_loading: item.pol,
        port_of_discharge: item.pod,
        payment_terms: 'Net 45 Days',
        total_amount: formatDotNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: hasDz || isAmbiguousDate ? 'needs_review' : 'checked',
    });
  });

  // Nordwerk Textil GmbH (DE: DD.MM.YYYY, comma decimal, PCS, EUR, CIF Hamburg)
  const deBuyers = [
    { po: 'NW-2711', poDate: '14.02.2027', shipDate: '24.03.2027', pol: 'Chennai', lines: 3 },
    { po: 'NW-2712', poDate: '17.02.2027', shipDate: '28.03.2027', pol: 'Nhava Sheva (JNPT)', lines: 2 },
    { po: 'NW-2713', poDate: '16.03.2027', shipDate: '22.04.2027', pol: 'Tuticorin', lines: 5 },
    { po: 'NW-2714', poDate: '21.03.2027', shipDate: '27.04.2027', pol: 'ICD Whitefield Bengaluru', lines: 1 },
    { po: 'NW-2715', poDate: '19.04.2027', shipDate: '26.05.2027', pol: 'Chennai', lines: 4 },
  ];

  deBuyers.forEach((item, idx) => {
    const lines: SampleLineSpec[] = [];
    let total = 0;
    for (let l = 0; l < item.lines; l++) {
      const cat = STYLE_CATALOG[(idx + l + 2) % 10];
      const qty = 80 + l * 30 + idx * 15;
      const price = Number((cat.usdPrice * 0.92).toFixed(2));
      const amt = Number((qty * price).toFixed(2));
      total = Number((total + amt).toFixed(2));
      lines.push({
        style_code: cat.style,
        description: cat.desc,
        qty: formatIntComma(qty),
        unit: 'PCS',
        unit_price: formatCommaNumber(price),
        line_amount: formatCommaNumber(amt),
      });
    }
    specs.push({
      id: `sample-${specs.length + 1}`,
      fileName: `${item.po}_Nordwerk.pdf`,
      buyerKey: 'DE',
      layoutVariant: 'DE-DIN-Formal',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
      },
      header: {
        po_number: item.po,
        buyer_name: 'Nordwerk Textil GmbH',
        po_date: item.poDate,
        ship_date: item.shipDate,
        currency: 'EUR',
        incoterm: 'CIF',
        port_of_loading: item.pol,
        port_of_discharge: 'Hamburg',
        payment_terms: 'LC 60 Days',
        total_amount: formatCommaNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  });

  // Kestrel & Finch Ltd (GB: DD/MM/YYYY, dot decimal, PCS, GBP, FOB Felixstowe)
  const gbBuyers = [
    { po: 'KF-2721', poDate: '15/02/2027', shipDate: '25/03/2027', pol: 'Nhava Sheva (JNPT)', lines: 2 },
    { po: 'KF-2722', poDate: '20/02/2027', shipDate: '30/03/2027', pol: 'Chennai', lines: 4 },
    { po: 'KF-2723', poDate: '18/03/2027', shipDate: '24/04/2027', pol: 'Tuticorin', lines: 3 },
    { po: 'KF-2724', poDate: '23/03/2027', shipDate: '29/04/2027', pol: 'ICD Whitefield Bengaluru', lines: 6 },
    { po: 'KF-2725', poDate: '17/04/2027', shipDate: '25/05/2027', pol: 'Nhava Sheva (JNPT)', lines: 1 },
  ];

  gbBuyers.forEach((item, idx) => {
    const lines: SampleLineSpec[] = [];
    let total = 0;
    for (let l = 0; l < item.lines; l++) {
      const cat = STYLE_CATALOG[(idx + l + 4) % 8];
      const qty = 150 + l * 25;
      const price = cat.style.startsWith('KF-')
        ? cat.usdPrice
        : Number((cat.usdPrice * 0.8).toFixed(2));
      const amt = Number((qty * price).toFixed(2));
      total = Number((total + amt).toFixed(2));
      lines.push({
        style_code: cat.style,
        description: cat.desc,
        qty: formatIntDot(qty),
        unit: 'PCS',
        unit_price: formatDotNumber(price),
        line_amount: formatDotNumber(amt),
      });
    }
    specs.push({
      id: `sample-${specs.length + 1}`,
      fileName: `${item.po}_KestrelFinch.pdf`,
      buyerKey: 'GB',
      layoutVariant: 'GB-Ruled-Classic',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
      },
      header: {
        po_number: item.po,
        buyer_name: 'Kestrel & Finch Ltd',
        po_date: item.poDate,
        ship_date: item.shipDate,
        currency: 'GBP',
        incoterm: 'FOB',
        port_of_loading: item.pol,
        port_of_discharge: 'Felixstowe',
        payment_terms: 'TT 30 Days',
        total_amount: formatDotNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  });

  // Saptagiri Retail Pvt Ltd (IN domestic: DD/MM/YYYY, dot decimal, PCS, INR, Buyer & Supplier GSTIN, Indian dispatch port, no foreign port of discharge)
  const inBuyers = [
    { po: 'SG-2731', poDate: '14/02/2027', shipDate: '22/03/2027', pol: 'ICD Whitefield Bengaluru', lines: 2 },
    { po: 'SG-2732', poDate: '19/02/2027', shipDate: '27/03/2027', pol: 'Chennai', lines: 3 },
    { po: 'SG-2733', poDate: '15/03/2027', shipDate: '21/04/2027', pol: 'Nhava Sheva (JNPT)', lines: 4 },
    { po: 'SG-2734', poDate: '22/03/2027', shipDate: '28/04/2027', pol: 'ICD Whitefield Bengaluru', lines: 1 },
    { po: 'SG-2735', poDate: '18/04/2027', shipDate: '24/05/2027', pol: 'Tuticorin', lines: 5 },
  ];

  inBuyers.forEach((item, idx) => {
    const lines: SampleLineSpec[] = [];
    let total = 0;
    for (let l = 0; l < item.lines; l++) {
      const isDomesticStyle = l % 2 === 0;
      const style = isDomesticStyle ? 'SG-9102' : 'SG-9108';
      const desc = isDomesticStyle ? 'Handloom Cotton Kurta' : 'Indigo Block Print Tunic';
      const price = isDomesticStyle ? 420.0 : 540.0;
      const qty = 120 + l * 40 + idx * 10;
      const amt = Number((qty * price).toFixed(2));
      total = Number((total + amt).toFixed(2));
      lines.push({
        style_code: style,
        description: desc,
        qty: formatIntDot(qty),
        unit: 'PCS',
        unit_price: formatDotNumber(price),
        line_amount: formatDotNumber(amt),
      });
    }
    specs.push({
      id: `sample-${specs.length + 1}`,
      fileName: `${item.po}_Saptagiri.pdf`,
      buyerKey: 'IN',
      layoutVariant: 'IN-Domestic-GST',
      supplier: {
        name: SUPPLIER_NAME,
        address: SUPPLIER_ADDRESS,
        gstin: SUPPLIER_GSTIN,
      },
      header: {
        po_number: item.po,
        buyer_name: 'Saptagiri Retail Pvt Ltd',
        po_date: item.poDate,
        ship_date: item.shipDate,
        currency: 'INR',
        incoterm: 'Ex-Works',
        port_of_loading: item.pol,
        payment_terms: 'NEFT 30 Days',
        buyer_gstin: '29AABCS1429B1Z5',
        total_amount: formatDotNumber(total),
      },
      lines,
      plantedMistake: null,
      expectedStatus: 'checked',
    });
  });

  // --- 9 Planted-mistake POs (samples 22 to 30) ---

  // 22: line_math (Nordwerk Textil GmbH — line 3 says 12.000,00 instead of 10.200,00)
  specs.push({
    id: 'sample-22',
    fileName: 'NW-2791_LineMathError.pdf',
    buyerKey: 'DE',
    layoutVariant: 'DE-DIN-Formal',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'NW-2791',
      buyer_name: 'Nordwerk Textil GmbH',
      po_date: '15.05.2027',
      ship_date: '25.06.2027',
      currency: 'EUR',
      incoterm: 'CIF',
      port_of_loading: 'Chennai',
      port_of_discharge: 'Hamburg',
      payment_terms: 'LC 60 Days',
      total_amount: '15.700,00',
    },
    lines: [
      {
        style_code: 'NW-7710',
        description: 'Merino Knit Cardigan',
        qty: '100',
        unit: 'PCS',
        unit_price: '28,50',
        line_amount: '2.850,00',
      },
      {
        style_code: 'NW-7714',
        description: 'Poplin Dress Shirt',
        qty: '50',
        unit: 'PCS',
        unit_price: '17,00',
        line_amount: '850,00',
      },
      {
        style_code: 'ST-4480',
        description: 'Stretch Chino Trouser',
        qty: '120',
        unit: 'PCS',
        unit_price: '85,00',
        line_amount: '12.000,00', // 120 * 85 = 10.200,00
      },
    ],
    plantedMistake: {
      checkId: 'line_math',
      description: 'Line 3: 120 x 85,00 = 10.200,00 but PO prints 12.000,00',
    },
    expectedStatus: 'needs_review',
  });

  // 23: po_total (Kestrel & Finch Ltd — lines add up to 48,300.00, PO Total says 48,800.00)
  specs.push({
    id: 'sample-23',
    fileName: 'KF-2792_TotalMismatch.pdf',
    buyerKey: 'GB',
    layoutVariant: 'GB-Ruled-Classic',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'KF-2792',
      buyer_name: 'Kestrel & Finch Ltd',
      po_date: '18/05/2027',
      ship_date: '28/06/2027',
      currency: 'GBP',
      incoterm: 'FOB',
      port_of_loading: 'Nhava Sheva (JNPT)',
      port_of_discharge: 'Felixstowe',
      payment_terms: 'TT 30 Days',
      total_amount: '48,800.00', // lines sum to 48,300.00
    },
    lines: [
      {
        style_code: 'KF-2045',
        description: 'Twill Overshirt Jacket',
        qty: '1,000',
        unit: 'PCS',
        unit_price: '24.00',
        line_amount: '24,000.00',
      },
      {
        style_code: 'ST-4475',
        description: 'Brushed Fleece Pullover',
        qty: '1,500',
        unit: 'PCS',
        unit_price: '16.20',
        line_amount: '24,300.00',
      },
    ],
    plantedMistake: {
      checkId: 'po_total',
      description: 'Lines add up to 48,300.00 but PO total says 48,800.00',
    },
    expectedStatus: 'needs_review',
  });

  // 24: duplicate_po (Harbor Lane Apparel Inc. — PO-8812 already in baseline register)
  specs.push({
    id: 'sample-24',
    fileName: 'PO-8812_DuplicatePO.pdf',
    buyerKey: 'US',
    layoutVariant: 'US-Boxed-Modern',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'PO-8812',
      buyer_name: 'Harbor Lane Apparel Inc.',
      po_date: '05/20/2027',
      ship_date: '06/25/2027',
      currency: 'USD',
      incoterm: 'FOB',
      port_of_loading: 'Chennai',
      port_of_discharge: 'Newark NJ',
      payment_terms: 'Net 45 Days',
      total_amount: '2,600.00',
    },
    lines: [
      {
        style_code: 'ST-4471',
        description: 'Organic Cotton Crew Tee',
        qty: '400',
        unit: 'PCS',
        unit_price: '6.50',
        line_amount: '2,600.00',
      },
    ],
    plantedMistake: {
      checkId: 'duplicate_po',
      description: 'PO-8812 is already present in the baseline register',
    },
    expectedStatus: 'needs_review',
  });

  // 25: date_ambiguous (unknown-format buyer with 03/04/2027)
  specs.push({
    id: 'sample-25',
    fileName: 'MO-2794_AmbiguousDate.pdf',
    buyerKey: 'UNKNOWN',
    layoutVariant: 'US-Boxed-Modern',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'MO-2794',
      buyer_name: 'Meridian Outfitting Co.',
      po_date: '03/04/2027',
      ship_date: '25/05/2027',
      currency: 'USD',
      incoterm: 'FOB',
      port_of_loading: 'Tuticorin',
      port_of_discharge: 'Newark NJ',
      payment_terms: 'Net 30 Days',
      total_amount: '3,250.00',
    },
    lines: [
      {
        style_code: 'ST-4471',
        description: 'Organic Cotton Crew Tee',
        qty: '500',
        unit: 'PCS',
        unit_price: '6.50',
        line_amount: '3,250.00',
      },
    ],
    plantedMistake: {
      checkId: 'date_ambiguous',
      description: 'Date 03/04/2027 is ambiguous for an unknown-format buyer',
    },
    expectedStatus: 'needs_review',
  });

  // 26: unit_dz_pcs (Harbor Lane Apparel Inc. — 50 DZ)
  specs.push({
    id: 'sample-26',
    fileName: 'HL-2795_DozensUnit.pdf',
    buyerKey: 'US',
    layoutVariant: 'US-Boxed-Modern',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'HL-2795',
      buyer_name: 'Harbor Lane Apparel Inc.',
      po_date: '05/22/2027',
      ship_date: '06/28/2027',
      currency: 'USD',
      incoterm: 'FOB',
      port_of_loading: 'ICD Whitefield Bengaluru',
      port_of_discharge: 'Los Angeles CA',
      payment_terms: 'Net 45 Days',
      total_amount: '3,900.00',
    },
    lines: [
      {
        style_code: 'ST-4471',
        description: 'Organic Cotton Crew Tee',
        qty: '50',
        unit: 'DZ',
        unit_price: '78.00',
        line_amount: '3,900.00',
      },
    ],
    plantedMistake: {
      checkId: 'unit_dz_pcs',
      description: '50 DZ converts to 600 PCS in the register',
    },
    expectedStatus: 'needs_review',
  });

  // 27: price_jump (Kestrel & Finch Ltd — KF-2041 at 4.10 vs 3.36, +22%)
  specs.push({
    id: 'sample-27',
    fileName: 'KF-2796_PriceJump.pdf',
    buyerKey: 'GB',
    layoutVariant: 'GB-Ruled-Classic',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'KF-2796',
      buyer_name: 'Kestrel & Finch Ltd',
      po_date: '21/05/2027',
      ship_date: '29/06/2027',
      currency: 'GBP',
      incoterm: 'FOB',
      port_of_loading: 'Chennai',
      port_of_discharge: 'Felixstowe',
      payment_terms: 'TT 30 Days',
      total_amount: '2,050.00',
    },
    lines: [
      {
        style_code: 'KF-2041',
        description: 'Heavy Jersey Henley',
        qty: '500',
        unit: 'PCS',
        unit_price: '4.10',
        line_amount: '2,050.00',
      },
    ],
    plantedMistake: {
      checkId: 'price_jump',
      description: 'Unit price 4.10 is 22% above last order (3.36)',
    },
    expectedStatus: 'needs_review',
  });

  // 28: required_fields (Saptagiri Retail Pvt Ltd — missing ship_date)
  specs.push({
    id: 'sample-28',
    fileName: 'SG-2797_MissingShipDate.pdf',
    buyerKey: 'IN',
    layoutVariant: 'IN-Domestic-GST',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
      gstin: SUPPLIER_GSTIN,
    },
    header: {
      po_number: 'SG-2797',
      buyer_name: 'Saptagiri Retail Pvt Ltd',
      po_date: '24/05/2027',
      // ship_date intentionally omitted
      currency: 'INR',
      incoterm: 'Ex-Works',
      port_of_loading: 'ICD Whitefield Bengaluru',
      payment_terms: 'NEFT 30 Days',
      buyer_gstin: '29AABCS1429B1Z5',
      total_amount: '84,000.00',
    },
    lines: [
      {
        style_code: 'SG-9102',
        description: 'Handloom Cotton Kurta',
        qty: '200',
        unit: 'PCS',
        unit_price: '420.00',
        line_amount: '84,000.00',
      },
    ],
    plantedMistake: {
      checkId: 'required_fields',
      description: 'Required Ship Date is missing from the PO',
    },
    expectedStatus: 'needs_review',
  });

  // 29: gstin_format (Saptagiri Retail Pvt Ltd — malformed 14-char Buyer GSTIN)
  specs.push({
    id: 'sample-29',
    fileName: 'SG-2798_InvalidGSTIN.pdf',
    buyerKey: 'IN',
    layoutVariant: 'IN-Domestic-GST',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
      gstin: SUPPLIER_GSTIN,
    },
    header: {
      po_number: 'SG-2798',
      buyer_name: 'Saptagiri Retail Pvt Ltd',
      po_date: '25/05/2027',
      ship_date: '28/06/2027',
      currency: 'INR',
      incoterm: 'Ex-Works',
      port_of_loading: 'Chennai',
      payment_terms: 'NEFT 30 Days',
      buyer_gstin: '29AABCS1429B1Z', // 14 chars, invalid
      total_amount: '54,000.00',
    },
    lines: [
      {
        style_code: 'SG-9108',
        description: 'Indigo Block Print Tunic',
        qty: '100',
        unit: 'PCS',
        unit_price: '540.00',
        line_amount: '54,000.00',
      },
    ],
    plantedMistake: {
      checkId: 'gstin_format',
      description: 'Buyer GSTIN is 14 characters instead of 15',
    },
    expectedStatus: 'needs_review',
  });

  // 30: ship_after_po (Nordwerk Textil GmbH — ship_date earlier than po_date)
  specs.push({
    id: 'sample-30',
    fileName: 'NW-2799_ShipBeforePO.pdf',
    buyerKey: 'DE',
    layoutVariant: 'DE-DIN-Formal',
    supplier: {
      name: SUPPLIER_NAME,
      address: SUPPLIER_ADDRESS,
    },
    header: {
      po_number: 'NW-2799',
      buyer_name: 'Nordwerk Textil GmbH',
      po_date: '26.05.2027',
      ship_date: '15.05.2027', // before po_date
      currency: 'EUR',
      incoterm: 'CIF',
      port_of_loading: 'Tuticorin',
      port_of_discharge: 'Hamburg',
      payment_terms: 'LC 60 Days',
      total_amount: '4.275,00',
    },
    lines: [
      {
        style_code: 'NW-7710',
        description: 'Merino Knit Cardigan',
        qty: '150',
        unit: 'PCS',
        unit_price: '28,50',
        line_amount: '4.275,00',
      },
    ],
    plantedMistake: {
      checkId: 'ship_after_po',
      description: 'Ship Date 15.05.2027 is earlier than PO Date 26.05.2027',
    },
    expectedStatus: 'needs_review',
  });

  return specs;
}

function renderUsOrUnknownPdf(doc: jsPDF, spec: SampleGroundTruth): void {
  const h = spec.header;
  // Header banner
  doc.setFillColor(31, 78, 121);
  doc.rect(14, 14, 182, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PURCHASE ORDER', 18, 24);
  doc.setFontSize(10);
  doc.text(h.buyer_name, 192, 24, { align: 'right' });

  doc.setTextColor(28, 36, 48);
  doc.setFontSize(9);

  // Left: Buyer & Supplier block
  doc.setFont('helvetica', 'normal');
  doc.text('Buyer:', 14, 38);
  doc.setFont('helvetica', 'bold');
  doc.text(h.buyer_name, 36, 38);

  doc.setFont('helvetica', 'normal');
  doc.text('Supplier:', 14, 46);
  doc.setFont('helvetica', 'bold');
  doc.text(spec.supplier.name, 36, 46);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(spec.supplier.address, 36, 51);

  doc.setFontSize(9);
  doc.text('PO Number:', 14, 60);
  doc.setFont('helvetica', 'bold');
  doc.text(h.po_number, 42, 60);

  doc.setFont('helvetica', 'normal');
  doc.text('PO Date:', 14, 67);
  doc.text(h.po_date, 42, 67);

  if (h.ship_date) {
    doc.text('Ship Date:', 14, 74);
    doc.text(h.ship_date, 42, 74);
  }

  // Right: Logistics & Commercial Terms
  doc.text('Currency:', 112, 38);
  doc.text(h.currency, 148, 38);

  doc.text('Incoterm:', 112, 45);
  doc.text(h.incoterm, 148, 45);

  doc.text('Port of Loading:', 112, 52);
  doc.text(h.port_of_loading, 148, 52);

  if (h.port_of_discharge) {
    doc.text('Port of Discharge:', 112, 59);
    doc.text(h.port_of_discharge, 148, 59);
  }

  doc.text('Payment Terms:', 112, 66);
  doc.text(h.payment_terms, 148, 66);

  // Table header
  let y = 86;
  doc.setFillColor(240, 240, 236);
  doc.rect(14, y, 182, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Style', 16, y + 5.5);
  doc.text('Description', 42, y + 5.5);
  doc.text('Qty', 112, y + 5.5);
  doc.text('Unit', 130, y + 5.5);
  doc.text('Unit Price', 148, y + 5.5);
  doc.text('Line Amount', 175, y + 5.5);

  y += 14;
  doc.setFont('helvetica', 'normal');
  for (const line of spec.lines) {
    doc.text(line.style_code, 16, y);
    doc.text(line.description, 42, y);
    doc.text(line.qty, 112, y);
    doc.text(line.unit, 130, y);
    doc.text(line.unit_price, 148, y);
    doc.text(line.line_amount, 175, y);
    doc.setDrawColor(227, 225, 218);
    doc.line(14, y + 3, 196, y + 3);
    y += 10;
  }

  // Total box
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PO Total:', 138, y);
  doc.text(h.currency, 163, y);
  doc.text(h.total_amount, 175, y);
}

function renderDePdf(doc: jsPDF, spec: SampleGroundTruth): void {
  const h = spec.header;
  // DIN-style right-aligned metadata block, dual DE/EN labels
  doc.setTextColor(28, 36, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(h.buyer_name, 14, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Textilhandel · Bremen / Hamburg · Germany', 14, 26);

  doc.setDrawColor(28, 36, 48);
  doc.setLineWidth(0.5);
  doc.line(14, 30, 196, 30);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('BESTELLUNG / PURCHASE ORDER', 14, 39);

  // Right metadata box
  doc.setDrawColor(200, 200, 195);
  doc.rect(116, 34, 80, 46);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('PO Number:', 120, 41);
  doc.setFont('helvetica', 'bold');
  doc.text(h.po_number, 154, 41);

  doc.setFont('helvetica', 'normal');
  doc.text('PO Date:', 120, 48);
  doc.text(h.po_date, 154, 48);

  if (h.ship_date) {
    doc.text('Ship Date:', 120, 55);
    doc.text(h.ship_date, 154, 55);
  }
  doc.text('Currency:', 120, 62);
  doc.text(h.currency, 154, 62);
  doc.text('Incoterm:', 120, 69);
  doc.text(h.incoterm, 154, 69);
  doc.text('Payment Terms:', 120, 76);
  doc.text(h.payment_terms, 154, 76);

  // Left Buyer + Supplier + Ports
  doc.text('Buyer:', 14, 48);
  doc.setFont('helvetica', 'bold');
  doc.text(h.buyer_name, 48, 48);
  doc.setFont('helvetica', 'normal');

  doc.text('Supplier:', 14, 55);
  doc.setFont('helvetica', 'bold');
  doc.text(spec.supplier.name, 48, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(spec.supplier.address, 48, 60);

  doc.setFontSize(8.5);
  doc.text('Port of Loading:', 14, 68);
  doc.text(h.port_of_loading, 48, 68);
  if (h.port_of_discharge) {
    doc.text('Port of Discharge:', 14, 75);
    doc.text(h.port_of_discharge, 48, 75);
  }

  // Table
  let y = 90;
  doc.setDrawColor(28, 36, 48);
  doc.line(14, y, 196, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Style', 14, y + 5);
  doc.text('Description', 40, y + 5);
  doc.text('Qty', 112, y + 5);
  doc.text('Unit', 128, y + 5);
  doc.text('Unit Price', 146, y + 5);
  doc.text('Line Amount', 173, y + 5);
  doc.line(14, y + 8, 196, y + 8);

  y += 14;
  doc.setFont('helvetica', 'normal');
  for (const line of spec.lines) {
    doc.text(line.style_code, 14, y);
    doc.text(line.description, 40, y);
    doc.text(line.qty, 112, y);
    doc.text(line.unit, 128, y);
    doc.text(line.unit_price, 146, y);
    doc.text(line.line_amount, 173, y);
    y += 9;
  }

  doc.line(14, y, 196, y);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PO Total:', 136, y);
  doc.text(h.currency, 158, y);
  doc.text(h.total_amount, 173, y);
}

function renderGbPdf(doc: jsPDF, spec: SampleGroundTruth): void {
  const h = spec.header;
  // Classic UK grid-bordered order sheet
  doc.setTextColor(28, 36, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(h.buyer_name, 14, 22);

  doc.setFontSize(11);
  doc.text('ORDER FORM', 196, 22, { align: 'right' });

  // Grid boxes for metadata
  doc.setDrawColor(160, 165, 170);
  doc.rect(14, 28, 92, 48);
  doc.rect(108, 28, 88, 48);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Buyer:', 17, 35);
  doc.setFont('helvetica', 'bold');
  doc.text(h.buyer_name, 46, 35);

  doc.setFont('helvetica', 'normal');
  doc.text('Supplier:', 17, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(spec.supplier.name, 46, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(spec.supplier.address, 46, 47);

  doc.setFontSize(8.5);
  doc.text('Port of Loading:', 17, 56);
  doc.text(h.port_of_loading, 46, 56);

  if (h.port_of_discharge) {
    doc.text('Port of Discharge:', 17, 63);
    doc.text(h.port_of_discharge, 46, 63);
  }

  doc.text('Payment Terms:', 17, 70);
  doc.text(h.payment_terms, 46, 70);

  doc.text('PO Number:', 112, 35);
  doc.setFont('helvetica', 'bold');
  doc.text(h.po_number, 144, 35);

  doc.setFont('helvetica', 'normal');
  doc.text('PO Date:', 112, 43);
  doc.text(h.po_date, 144, 43);

  if (h.ship_date) {
    doc.text('Ship Date:', 112, 51);
    doc.text(h.ship_date, 144, 51);
  }

  doc.text('Incoterm:', 112, 59);
  doc.text(h.incoterm, 144, 59);
  doc.text('Currency:', 112, 67);
  doc.text(h.currency, 144, 67);

  // Full bordered table
  let y = 84;
  doc.setFillColor(235, 238, 242);
  doc.rect(14, y, 182, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Style', 16, y + 5.5);
  doc.text('Description', 42, y + 5.5);
  doc.text('Qty', 112, y + 5.5);
  doc.text('Unit', 129, y + 5.5);
  doc.text('Unit Price', 147, y + 5.5);
  doc.text('Line Amount', 173, y + 5.5);

  y += 8;
  doc.setFont('helvetica', 'normal');
  for (const line of spec.lines) {
    doc.rect(14, y, 182, 9);
    doc.text(line.style_code, 16, y + 6);
    doc.text(line.description, 42, y + 6);
    doc.text(line.qty, 112, y + 6);
    doc.text(line.unit, 129, y + 6);
    doc.text(line.unit_price, 147, y + 6);
    doc.text(line.line_amount, 173, y + 6);
    y += 9;
  }

  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PO Total:', 136, y);
  doc.text(h.currency, 158, y);
  doc.text(h.total_amount, 173, y);
}

function renderInPdf(doc: jsPDF, spec: SampleGroundTruth): void {
  const h = spec.header;
  // Indian domestic layout with Buyer GSTIN & Supplier GSTIN
  doc.setDrawColor(31, 78, 121);
  doc.setLineWidth(0.7);
  doc.rect(12, 12, 186, 268);

  doc.setTextColor(28, 36, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('DOMESTIC PURCHASE ORDER', 105, 22, { align: 'center' });

  doc.setFontSize(11);
  doc.text(h.buyer_name, 16, 33);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Buyer:', 16, 40);
  doc.text(h.buyer_name, 42, 40);

  if (h.buyer_gstin) {
    doc.text('Buyer GSTIN:', 16, 47);
    doc.setFont('helvetica', 'bold');
    doc.text(h.buyer_gstin, 42, 47);
    doc.setFont('helvetica', 'normal');
  }

  doc.text('Supplier:', 16, 55);
  doc.setFont('helvetica', 'bold');
  doc.text(spec.supplier.name, 42, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(spec.supplier.address, 42, 60);
  doc.setFontSize(8.5);
  if (spec.supplier.gstin) {
    doc.text('Supplier GSTIN:', 16, 67);
    doc.text(spec.supplier.gstin, 42, 67);
  }

  doc.text('PO Number:', 120, 33);
  doc.setFont('helvetica', 'bold');
  doc.text(h.po_number, 152, 33);

  doc.setFont('helvetica', 'normal');
  doc.text('PO Date:', 120, 40);
  doc.text(h.po_date, 152, 40);

  if (h.ship_date) {
    doc.text('Ship Date:', 120, 47);
    doc.text(h.ship_date, 152, 47);
  }

  doc.text('Incoterm:', 120, 54);
  doc.text(h.incoterm, 152, 54);
  doc.text('Port of Loading:', 120, 61);
  doc.text(h.port_of_loading, 152, 61);
  doc.text('Currency:', 120, 68);
  doc.text(h.currency, 152, 68);
  doc.text('Payment Terms:', 120, 75);
  doc.text(h.payment_terms, 152, 75);

  let y = 84;
  doc.setFillColor(242, 245, 248);
  doc.rect(16, y, 178, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Style', 18, y + 5.5);
  doc.text('Description', 42, y + 5.5);
  doc.text('Qty', 110, y + 5.5);
  doc.text('Unit', 126, y + 5.5);
  doc.text('Unit Price', 142, y + 5.5);
  doc.text('Line Amount', 168, y + 5.5);

  y += 14;
  doc.setFont('helvetica', 'normal');
  for (const line of spec.lines) {
    doc.text(line.style_code, 18, y);
    doc.text(line.description, 42, y);
    doc.text(line.qty, 110, y);
    doc.text(line.unit, 126, y);
    doc.text(line.unit_price, 142, y);
    doc.text(line.line_amount, 168, y);
    y += 10;
  }

  y += 6;
  doc.setDrawColor(200, 200, 200);
  doc.line(16, y, 194, y);
  y += 8;
  doc.setFontSize(8.5);
  doc.text('Note: All line rates and totals are inclusive of 5% domestic GST.', 16, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PO Total:', 132, y);
  doc.text(h.currency, 154, y);
  doc.text(h.total_amount, 168, y);
}

export function renderSamplePdfBytes(spec: SampleGroundTruth): Uint8Array {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  if (spec.buyerKey === 'DE') {
    renderDePdf(doc, spec);
  } else if (spec.buyerKey === 'GB') {
    renderGbPdf(doc, spec);
  } else if (spec.buyerKey === 'IN') {
    renderInPdf(doc, spec);
  } else {
    renderUsOrUnknownPdf(doc, spec);
  }
  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}

export function generateSampleFixtures(): GeneratedSample[] {
  const specs = buildSpecs();
  return specs.map((groundTruth) => ({
    groundTruth,
    pdfBytes: renderSamplePdfBytes(groundTruth),
  }));
}

/**
 * Curated subset of 6 POs across all 4 buyers + planted mistakes for quick one-click demos.
 */
export function generateQuickDemoFixtures(): GeneratedSample[] {
  const all = generateSampleFixtures();
  const pickIndices = [0, 6, 16, 21, 22, 23]; // HL-2701 (03/04 + DZ), NW-2711, SG-2731, NW-2791 (line_math), KF-2792 (po_total), PO-8812 (duplicate_po)
  return pickIndices.map((i) => all[i]);
}
