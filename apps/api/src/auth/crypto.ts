import crypto from 'node:crypto';
import argon2 from 'argon2';

export async function hashPassword(plainText: string): Promise<string> {
  return argon2.hash(plainText, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, plainText: string): Promise<boolean> {
  return argon2.verify(hash, plainText);
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(phone: string): string {
  return phone.trim().replace(/[\s\-()]/g, '');
}

const ENCRYPTED_PREFIX = 'enc:v1:';

function deriveAesKey(rawKey: string): Buffer {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest();
}

export function encryptSecretAtRest(plainText: string, rawKey?: string): string {
  if (!rawKey) {
    return plainText;
  }
  const key = deriveAesKey(rawKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecretAtRest(stored: string, rawKey?: string): string {
  if (!stored.startsWith(ENCRYPTED_PREFIX)) {
    // Backward compatibility for legacy plaintext base32 TOTP secrets.
    return stored;
  }
  if (!rawKey) {
    throw new Error('Missing key to decrypt encrypted secret');
  }
  const parts = stored.slice(ENCRYPTED_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveAesKey(rawKey);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64!, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64!, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64!, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
