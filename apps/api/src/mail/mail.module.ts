import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuthModule } from '../auth/auth.module';
import { MailController, MailImageController, SignaturesController } from './mail.controller';
import { SignaturesService } from './signatures.service';
import { MailService } from './mail.service';

@Module({
  imports: [AuthModule, AccountsModule],
  controllers: [MailController, MailImageController, SignaturesController],
  providers: [MailService, SignaturesService],
})
export class MailModule {}
