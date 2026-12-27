import { Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { AuthModule } from '../auth/auth.module'
import { PrismaModule } from '../prisma/prisma.module'
import { AdminAuditController } from './admin-audit.controller'
import { AdminAuditInterceptor } from './admin-audit.interceptor'
import { AdminAuditService } from './admin-audit.service'

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AdminAuditController],
  providers: [AdminAuditService, { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor }],
})
export class AdminAuditModule {}
