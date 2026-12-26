import crypto from 'node:crypto';
import { LicensePayload, LicensePayloadSchema } from '@lims/shared-types';

export interface Ed25519KeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
}

export interface LicenseVerificationResult {
  valid: boolean;
  mode: 'ACTIVE' | 'READ_ONLY_GRACE' | 'EXPIRED' | 'INVALID' | 'CLOCK_TAMPERED';
  payload?: LicensePayload;
  daysRemaining?: number;
  offlineDaysRemaining?: number;
  reason?: string;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

/**
 * Generates an Ed25519 asymmetric keypair for signing SaaS offline edge licenses.
 */
export function generateLicenseKeyPair(): Ed25519KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

/**
 * Signs a validated license payload into a compact EdDSA JWT-like token.
 */
export function signLicenseToken(payload: LicensePayload, privateKeyPem: string): string {
  const validated = LicensePayloadSchema.parse(payload);
  const header = toBase64Url(JSON.stringify({ alg: 'EdDSA', typ: 'LIMS-LIC' }));
  const body = toBase64Url(JSON.stringify(validated));
  const signingInput = `${header}.${body}`;
  const signature = crypto.sign(null, Buffer.from(signingInput, 'utf8'), privateKeyPem);
  return `${signingInput}.${toBase64Url(signature)}`;
}

/**
 * Verifies an offline signed Ed25519 license token with clock-rollback protection
 * and read-only grace mode support so patient results are never trapped offline.
 */
export function verifyLicenseToken(
  token: string,
  publicKeyPem: string,
  options?: {
    now?: Date;
    lastCloudSyncAt?: Date;
    lastVerifiedAt?: Date;
  },
): LicenseVerificationResult {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { valid: false, mode: 'INVALID', reason: 'Malformed license token format' };
    }

    const [headerB64, bodyB64, sigB64] = parts;
    const signingInput = `${headerB64}.${bodyB64}`;
    const signature = fromBase64Url(sigB64);

    const sigOk = crypto.verify(null, Buffer.from(signingInput, 'utf8'), publicKeyPem, signature);
    if (!sigOk) {
      return { valid: false, mode: 'INVALID', reason: 'Cryptographic Ed25519 signature mismatch' };
    }

    const rawJson = JSON.parse(fromBase64Url(bodyB64).toString('utf8'));
    const parsed = LicensePayloadSchema.safeParse(rawJson);
    if (!parsed.success) {
      return { valid: false, mode: 'INVALID', reason: 'Invalid license schema payload' };
    }

    const payload = parsed.data;
    const now = options?.now ?? new Date();
    const expiresAt = new Date(payload.expiresAt);

    // Anti-clock rollback guard (detects turning local OS clock backwards by > 1 hour)
    if (options?.lastVerifiedAt && now.getTime() + 3600_000 < options.lastVerifiedAt.getTime()) {
      return {
        valid: false,
        mode: 'CLOCK_TAMPERED',
        payload,
        reason: 'Local system clock appears to have been rolled back',
      };
    }

    const msPerDay = 86_400_000;
    const daysRemaining = Math.ceil((expiresAt.getTime() - now.getTime()) / msPerDay);

    if (now.getTime() > expiresAt.getTime()) {
      return {
        valid: false,
        mode: 'READ_ONLY_GRACE',
        payload,
        daysRemaining: 0,
        reason: 'Subscription expired — Read-Only delivery mode enabled until renewal',
      };
    }

    if (options?.lastCloudSyncAt) {
      const offlineDays = (now.getTime() - options.lastCloudSyncAt.getTime()) / msPerDay;
      const offlineDaysRemaining = Math.max(0, Math.ceil(payload.offlineGraceDays - offlineDays));
      if (offlineDays > payload.offlineGraceDays) {
        return {
          valid: false,
          mode: 'READ_ONLY_GRACE',
          payload,
          daysRemaining,
          offlineDaysRemaining: 0,
          reason: `Offline grace window (${payload.offlineGraceDays} days) exceeded — sync required`,
        };
      }
      return {
        valid: true,
        mode: 'ACTIVE',
        payload,
        daysRemaining,
        offlineDaysRemaining,
      };
    }

    return {
      valid: true,
      mode: 'ACTIVE',
      payload,
      daysRemaining,
      offlineDaysRemaining: payload.offlineGraceDays,
    };
  } catch (err) {
    return {
      valid: false,
      mode: 'INVALID',
      reason: err instanceof Error ? err.message : 'Unexpected verification error',
    };
  }
}
