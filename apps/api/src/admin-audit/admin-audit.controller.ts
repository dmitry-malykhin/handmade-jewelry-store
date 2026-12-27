import { Controller, Get, Query, UseGuards } from '@nestjs/common'
import { Role } from '@prisma/client'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { Roles } from '../common/decorators/roles.decorator'
import { AdminAuditService } from './admin-audit.service'
import { AdminAuditQueryDto } from './dto/admin-audit-query.dto'

@Controller('admin/audit-log')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminAuditController {
  constructor(private readonly adminAuditService: AdminAuditService) {}

  @Get()
  findAll(@Query() adminAuditQueryDto: AdminAuditQueryDto) {
    return this.adminAuditService.listAuditEntries(adminAuditQueryDto)
  }
}
