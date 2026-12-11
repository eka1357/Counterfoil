import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buyersConfig, checksConfig, fieldsConfig, findBuyerProfile } from './index';

describe('config files', () => {
  it('loads fields, buyers and checks configs', () => {
    expect(fieldsConfig.register_unit).toBe('PCS');
    expect(fieldsConfig.header.map((f) => f.id)).toContain('po_number');
    expect(fieldsConfig.header.map((f) => f.id)).toContain('port_of_discharge');
    const pod = fieldsConfig.header.find((f) => f.id === 'port_of_discharge');
    expect(pod).toMatchObject({
      id: 'port_of_discharge',
      label: 'Port of Discharge',
      required: false,
      type: 'text',
    });
    expect(fieldsConfig.line.map((f) => f.id)).toContain('qty');
    expect(buyersConfig.buyers.length).toBe(4);
    expect(checksConfig.checks.price_jump.max_change_pct).toBe(15);
    expect(checksConfig.checks.unit_dz_pcs.pcs_per_dz).toBe(12);
  });

  it('keeps src/config/*.json synced with root config/*.json', () => {
    const rootDir = path.resolve(process.cwd(), 'config');
    const srcDir = path.resolve(process.cwd(), 'src/config');
    for (const file of ['fields.json', 'buyers.json', 'checks.json']) {
      const rootJson = JSON.parse(fs.readFileSync(path.join(rootDir, file), 'utf8'));
      const srcJson = JSON.parse(fs.readFileSync(path.join(srcDir, file), 'utf8'));
      expect(srcJson).toEqual(rootJson);
    }
  });

  it('matches known buyers case-insensitively', () => {
    expect(findBuyerProfile('Harbor Lane Apparel Inc.')?.country).toBe('US');
    expect(findBuyerProfile('NORDWERK TEXTIL GMBH')?.decimal).toBe('comma');
    expect(findBuyerProfile('Unknown Exports LLC')).toBeUndefined();
  });
});
