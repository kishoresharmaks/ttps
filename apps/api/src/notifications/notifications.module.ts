import { Global, Module } from '@nestjs/common';
import { EmailService } from './email.adapter';
import { SmsService } from './sms.adapter';

@Global()
@Module({
  providers: [EmailService, SmsService],
  exports: [EmailService, SmsService],
})
export class NotificationsModule {}
