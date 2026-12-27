import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'
import type { AuditedEntityType } from '../audited-entities'

export const AUDITED_ENTITY_TYPES: AuditedEntityType[] = [
  'Product',
  'Discount',
  'SiteSettings',
  'Order',
  'Category',
  'Review',
  'System',
]

export class AdminAuditQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 30

  @IsIn(AUDITED_ENTITY_TYPES)
  @IsOptional()
  entityType?: AuditedEntityType

  @IsString()
  @MaxLength(64)
  @IsOptional()
  entityId?: string

  @IsString()
  @MaxLength(64)
  @IsOptional()
  actorUserId?: string
}
