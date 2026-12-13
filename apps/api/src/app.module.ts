import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountsModule } from './accounts/accounts.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CalendarModule } from './calendar/calendar.module';
import { MailModule } from './mail/mail.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.service';

@Module({
  imports: [
    // Limite geral por IP: 600 pedidos por minuto (a lista de mensagens carrega muitas imagens).
    // As rotas sensíveis (entrar, registar) levam um limite mais apertado com @Throttle().
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 600 }],
      // As verificações de saúde nunca são limitadas.
      skipIf: (ctx) => {
        const url: string = ctx.switchToHttp().getRequest().url ?? '';
        return url.startsWith('/health') || url.startsWith('/ready');
      },
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    AccountsModule,
    MailModule,
    CalendarModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
