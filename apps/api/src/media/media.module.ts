import { Global, Module } from '@nestjs/common';
import { loadApiEnv } from '../config/env';
import { LocalMediaStorage } from './local-media.storage';
import { MediaFilesController } from './media-files.controller';
import { MEDIA_STORAGE } from './media-storage.interface';
import { S3MediaStorage } from './s3-media.storage';

@Global()
@Module({
  controllers: [MediaFilesController],
  providers: [
    {
      provide: MEDIA_STORAGE,
      useFactory: () => {
        const env = loadApiEnv();
        if (env.MEDIA_STORAGE_DRIVER === 's3') {
          if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
            throw new Error(
              'S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when MEDIA_STORAGE_DRIVER=s3'
            );
          }
          return new S3MediaStorage({
            endpoint: env.S3_ENDPOINT,
            region: env.S3_REGION,
            bucket: env.S3_BUCKET,
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            publicBaseUrl: env.S3_PUBLIC_BASE_URL,
          });
        }
        return new LocalMediaStorage(env.MEDIA_LOCAL_DIR);
      },
    },
  ],
  exports: [MEDIA_STORAGE],
})
export class MediaModule {}
