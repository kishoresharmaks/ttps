import { BadRequestException } from '@nestjs/common';
import { AllowedFarmPhotoMimeType, MAX_FARM_PHOTO_BYTES } from '@ttps/shared';

export interface ValidatedImageInfo {
  mimeType: AllowedFarmPhotoMimeType;
  extension: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
}

/**
 * Validates uploaded image binary magic bytes and byte length server-side.
 * Never trusts client-supplied Content-Type headers or filenames.
 */
export function validateFarmPhotoBuffer(buffer: Buffer): ValidatedImageInfo {
  if (!buffer || buffer.byteLength === 0) {
    throw new BadRequestException({
      code: 'EMPTY_FILE',
      message: 'Uploaded file is empty',
    });
  }

  if (buffer.byteLength > MAX_FARM_PHOTO_BYTES) {
    throw new BadRequestException({
      code: 'FILE_TOO_LARGE',
      message: `Image size exceeds maximum allowed ${MAX_FARM_PHOTO_BYTES} bytes`,
    });
  }

  // JPEG: FF D8 FF
  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg', sizeBytes: buffer.byteLength };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png', sizeBytes: buffer.byteLength };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp', sizeBytes: buffer.byteLength };
  }

  throw new BadRequestException({
    code: 'INVALID_IMAGE_TYPE',
    message: 'Only JPEG, PNG, and WebP images are allowed',
  });
}
