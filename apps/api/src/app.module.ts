import { Module } from '@nestjs/common';
import { AccountsModule } from './accounts/accounts.module';
import { AuthModule } from './auth/auth.module';
import { CalendarModule } from './calendar/calendar.module';
import { MailModule } from './mail/mail.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.service';

@Module({
  imports: [PrismaModule, AuthModule, AccountsModule, MailModule, CalendarModule],
  controllers: [HealthController],
})
export class AppModule {}
