import { BadRequestException } from '@nestjs/common';
import { MAX_FARM_PHOTO_BYTES } from '@ttps/shared';
import { describe, expect, it } from 'vitest';
import { validateFarmPhotoBuffer } from './image-validator';
import { LocalMediaStorage } from './local-media.storage';

describe('F-203 image validation & storage safety', () => {
  it('accepts valid JPEG, PNG, and WebP magic bytes', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x10, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP'),
    ]);

    expect(validateFarmPhotoBuffer(jpeg).mimeType).toBe('image/jpeg');
    expect(validateFarmPhotoBuffer(png).mimeType).toBe('image/png');
    expect(validateFarmPhotoBuffer(webp).mimeType).toBe('image/webp');
  });

  it('rejects empty, oversized, and spoofed SVG/text payloads', () => {
    expect(() => validateFarmPhotoBuffer(Buffer.alloc(0))).toThrow(BadRequestException);
    expect(() => validateFarmPhotoBuffer(Buffer.alloc(MAX_FARM_PHOTO_BYTES + 1))).toThrow(
      BadRequestException
    );
    expect(() =>
      validateFarmPhotoBuffer(Buffer.from('<svg onload="alert(1)"></svg>', 'utf8'))
    ).toThrow(BadRequestException);
  });

  it('blocks path traversal keys in LocalMediaStorage', async () => {
    const storage = new LocalMediaStorage('./uploads');
    await expect(
      storage.putObject({
        key: '../secrets.txt',
        buffer: Buffer.from([0xff, 0xd8, 0xff]),
        contentType: 'image/jpeg',
      })
    ).rejects.toThrow();
  });
});
