import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator'

// #478: mirrors the products bulk-action cap — keeps one request from
// blocking the connection pool while staying well above a solo owner's
// real per-shipment-run batch size.
const MAX_BULK_SHIP_SIZE = 100

export class BulkShipItemDto {
  @IsString()
  @IsNotEmpty()
  orderId!: string

  @IsString()
  @IsNotEmpty()
  trackingNumber!: string
}

export class BulkShipOrdersDto {
  @IsString()
  @IsNotEmpty()
  shippingCarrier!: string

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_SHIP_SIZE)
  @ValidateNested({ each: true })
  @Type(() => BulkShipItemDto)
  items!: BulkShipItemDto[]
}
