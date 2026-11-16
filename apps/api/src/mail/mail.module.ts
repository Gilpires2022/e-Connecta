import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuthModule } from '../auth/auth.module';
import { MailController, MailImageController } from './mail.controller';
import { MailService } from './mail.service';

@Module({
  imports: [AuthModule, AccountsModule],
  controllers: [MailController, MailImageController],
  providers: [MailService],
})
export class MailModule {}
