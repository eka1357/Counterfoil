import fieldsRaw from './fields.json';
import buyersRaw from './buyers.json';
import checksRaw from './checks.json';

export type FieldType = 'text' | 'number' | 'date';

export interface FieldDefinition {
  id: string;
  label: string;
  required: boolean;
  type: FieldType;
  hint: string;
}

export interface FieldsConfig {
  header: FieldDefinition[];
  line: FieldDefinition[];
  register_unit: string;
}

export type DateOrder = 'MDY' | 'DMY' | 'YMD';
export type DecimalStyle = 'dot' | 'comma';

export interface BuyerProfile {
  name: string;
  country: string;
  date_order: DateOrder;
  decimal: DecimalStyle;
  default_unit: string;
  currency: string;
}

export interface BuyersConfig {
  buyers: BuyerProfile[];
}

export interface ChecksConfig {
  checks: {
    not_on_page: { enabled: boolean };
    required_fields: { enabled: boolean };
    line_math: { enabled: boolean; tolerance: number };
    po_total: { enabled: boolean; tolerance: number };
    unit_dz_pcs: { enabled: boolean; pcs_per_dz: number };
    date_ambiguous: { enabled: boolean };
    ship_after_po: { enabled: boolean };
    duplicate_po: { enabled: boolean };
    price_jump: { enabled: boolean; max_change_pct: number };
    gstin_format: { enabled: boolean };
    unknown_buyer: { enabled: boolean };
  };
  time: {
    manual_minutes_per_po: number | null;
    _note?: string;
  };
}

export const fieldsConfig = fieldsRaw as FieldsConfig;
export const buyersConfig = buyersRaw as BuyersConfig;
export const checksConfig = checksRaw as ChecksConfig;

export function findBuyerProfile(buyerName: string | undefined | null): BuyerProfile | undefined {
  if (!buyerName) return undefined;
  const normalised = buyerName.trim().toLowerCase().replace(/\s+/g, ' ');
  return buyersConfig.buyers.find((b) => {
    const target = b.name.toLowerCase();
    return target === normalised || normalised.includes(target) || target.includes(normalised);
  });
}
