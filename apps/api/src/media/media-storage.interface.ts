export const MEDIA_STORAGE = Symbol('MEDIA_STORAGE');

export interface PutObjectInput {
  key: string;
  buffer: Buffer;
  contentType: string;
}

export interface PutObjectResult {
  key: string;
  url: string;
}

export interface MediaStorage {
  putObject(input: PutObjectInput): Promise<PutObjectResult>;
  deleteObject(key: string): Promise<void>;
}
