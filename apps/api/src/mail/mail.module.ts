import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuthModule } from '../auth/auth.module';
import { ArchiveService } from './archive.service';
import { FinderService } from './finder.service';
import {
  MailController,
  MailImageController,
  MailSearchController,
  QuotaController,
  SignaturesController,
} from './mail.controller';
import { QuotaService } from './quota.service';
import { SignaturesService } from './signatures.service';
import { MailService } from './mail.service';
import { SyncQueueService } from './queue/sync-queue.service';
import { SyncStateService } from './queue/sync-state.service';

@Module({
  imports: [AuthModule, AccountsModule],
  controllers: [
    QuotaController,
    MailSearchController,
    MailController,
    MailImageController,
    SignaturesController,
  ],
  providers: [
    MailService,
    SignaturesService,
    ArchiveService,
    FinderService,
    QuotaService,
    SyncQueueService,
    SyncStateService,
  ],
})
export class MailModule {}
