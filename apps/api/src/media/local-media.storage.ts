import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MediaStorage, PutObjectInput, PutObjectResult } from './media-storage.interface';

const SAFE_KEY_PATTERN = /^farms\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export class LocalMediaStorage implements MediaStorage {
  constructor(private readonly rootDir: string) {}

  private resolveSafePath(key: string): string {
    if (!SAFE_KEY_PATTERN.test(key)) {
      throw new Error(`Unsafe media storage key: ${key}`);
    }
    const base = path.resolve(this.rootDir);
    const target = path.resolve(base, key);
    if (!target.startsWith(`${base}${path.sep}`)) {
      throw new Error('Path traversal attempt blocked');
    }
    return target;
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const filePath = this.resolveSafePath(input.key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, input.buffer);
    return {
      key: input.key,
      url: `/media/files/${input.key}`,
    };
  }

  async deleteObject(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await unlink(filePath).catch(() => {});
  }
}
