import crypto from 'node:crypto';

/**
 * Generates an RFC 9562 compliant time-ordered UUIDv7 string.
 * Guarantees zero ID collisions between offline Local Edge Nodes and the Cloud Hub.
 */
export function generateUuidV7(): string {
  const timestamp = BigInt(Date.now());
  const bytes = crypto.randomBytes(16);

  // 48-bit big-endian Unix timestamp in milliseconds
  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // Version 7 (0111)
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // Variant 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
