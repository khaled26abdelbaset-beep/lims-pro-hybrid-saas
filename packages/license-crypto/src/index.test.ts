import { describe, expect, it } from 'vitest';
import { generateLicenseKeyPair, signLicenseToken, verifyLicenseToken } from './index';

describe('@lims/license-crypto Ed25519 offline licensing', () => {
  const keys = generateLicenseKeyPair();
  const basePayload = {
    tenantId: '01940000-0000-7000-8000-000000000001',
    tenantSlug: 'alnoor-lab',
    planCode: 'PRO' as const,
    maxBranches: 5,
    maxUsers: 25,
    features: ['CORE_LIMS', 'MOBILE_ADMIN', 'HYBRID_SYNC', 'ARCHIVE_SEARCH'],
    issuedAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2027-12-01T00:00:00.000Z',
    offlineGraceDays: 14,
  };

  it('signs and verifies a valid active license', () => {
    const token = signLicenseToken(basePayload, keys.privateKeyPem);
    const res = verifyLicenseToken(token, keys.publicKeyPem, {
      now: new Date('2026-12-26T00:00:00.000Z'),
      lastCloudSyncAt: new Date('2026-12-24T00:00:00.000Z'),
    });
    expect(res.valid).toBe(true);
    expect(res.mode).toBe('ACTIVE');
    expect(res.payload?.tenantSlug).toBe('alnoor-lab');
    expect(res.offlineDaysRemaining).toBe(12);
  });

  it('rejects tampered tokens', () => {
    const token = signLicenseToken(basePayload, keys.privateKeyPem);
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}x.${parts[2]}`;
    const res = verifyLicenseToken(tampered, keys.publicKeyPem);
    expect(res.valid).toBe(false);
    expect(res.mode).toBe('INVALID');
  });

  it('switches to READ_ONLY_GRACE when offline grace window is exceeded', () => {
    const token = signLicenseToken(basePayload, keys.privateKeyPem);
    const res = verifyLicenseToken(token, keys.publicKeyPem, {
      now: new Date('2026-12-26T00:00:00.000Z'),
      lastCloudSyncAt: new Date('2026-12-01T00:00:00.000Z'), // 25 days offline > 14
    });
    expect(res.valid).toBe(false);
    expect(res.mode).toBe('READ_ONLY_GRACE');
  });

  it('detects system clock rollback tampering', () => {
    const token = signLicenseToken(basePayload, keys.privateKeyPem);
    const res = verifyLicenseToken(token, keys.publicKeyPem, {
      now: new Date('2026-12-20T00:00:00.000Z'),
      lastVerifiedAt: new Date('2026-12-26T00:00:00.000Z'),
    });
    expect(res.valid).toBe(false);
    expect(res.mode).toBe('CLOCK_TAMPERED');
  });
});
