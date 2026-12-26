import { describe, expect, it } from 'vitest';
import { buildEscPosReceipt, buildZplBarcodeLabel } from './index';

describe('@lims/local-bridge silent printer builders', () => {
  it('generates valid ZPL II thermal barcode commands', () => {
    const zpl = buildZplBarcodeLabel({
      barcode: 'SMP-261226-0001-1',
      patientName: 'Ahmed Mohamed',
      ageSex: '36Y/M',
      tubeLabel: 'EDTA',
      testCodes: ['CBC', 'HBA1C'],
      collectedAt: '2026-12-26 10:15',
    });
    expect(zpl).toContain('^XA');
    expect(zpl).toContain('^FD' + 'SMP-261226-0001-1');
    expect(zpl).toContain('CBC,HBA1C');
    expect(zpl).toContain('^XZ');
  });

  it('generates ESC/POS thermal receipt with portal access code and remaining due', () => {
    const receipt = buildEscPosReceipt({
      labName: 'Al-Noor Lab',
      visitNumber: 'B01-261226-0001',
      patientName: 'Ahmed Mohamed',
      items: [{ code: 'CBC', name: 'CBC', price: 180 }],
      netTotal: 180,
      paidAmount: 100,
      portalAccessCode: '482910',
    });
    expect(receipt).toContain('REMAINING:   80 EGP');
    expect(receipt).toContain('PORTAL CODE: 482910');
  });
});
