import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuthModule } from '../auth/auth.module';
import { ArchiveService } from './archive.service';
import { FinderService } from './finder.service';
import { MailController, MailImageController, MailSearchController, SignaturesController } from './mail.controller';
import { SignaturesService } from './signatures.service';
import { MailService } from './mail.service';

@Module({
  imports: [AuthModule, AccountsModule],
  controllers: [MailSearchController, MailController, MailImageController, SignaturesController],
  providers: [MailService, SignaturesService, ArchiveService, FinderService],
})
export class MailModule {}
