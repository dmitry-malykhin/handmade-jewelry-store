import { SHIPPING_METHOD_IDS, type ShippingMethodId } from '@jewelry/shared'
import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidateNested,
  type ValidationOptions,
} from 'class-validator'

// Handmade business rule — each piece is unique, you can never order
// two of the same product in the same order. Custom decorator runs on
// the items[] array of CreateOrderDto and rejects any duplicates.
function HasUniqueProductIds(validationOptions?: ValidationOptions) {
  return function (target: object, propertyName: string) {
    registerDecorator({
      name: 'hasUniqueProductIds',
      target: target.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (!Array.isArray(value)) return false
          const productIds = value
            .map((orderItem: { productId?: unknown }) => orderItem?.productId)
            .filter((productId): productId is string => typeof productId === 'string')
          return new Set(productIds).size === productIds.length
        },
        defaultMessage() {
          return 'Each handmade piece is unique — you cannot order the same product twice in one order'
        },
      },
    })
  }
}

export class OrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string

  @IsInt()
  @Min(1)
  @Max(1, { message: 'Each handmade piece is unique — quantity per line item must be 1' })
  quantity: number

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  price: number

  // Ignored: the server builds the snapshot from the product row (#762). Still accepted so
  // a browser tab running a pre-#762 web build does not get a 400 from forbidNonWhitelisted.
  @IsOptional()
  @IsObject()
  productSnapshot?: unknown
}

// Same limits as UpsertAddressDto and the web checkout schema: these strings reach the
// confirmation e-mail, the admin UI and the shipping label.
export class ShippingAddressDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1: string

  @IsString()
  @IsOptional()
  @MaxLength(200)
  addressLine2?: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string

  @IsString()
  @IsOptional()
  @MaxLength(100)
  state?: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  postalCode: string

  @IsString()
  @Length(2, 2)
  country: string

  @IsString()
  @IsOptional()
  @MaxLength(30)
  phone?: string
}

export class CreateOrderDto {
  // No userId field — server derives it from the caller's JWT (null for guests).
  // Accepting a client-supplied userId was CVE-worthy (issue #391).

  @IsEmail()
  @IsOptional()
  guestEmail?: string

  // Every piece is unique (quantity 1), so 50 lines is far above any real basket.
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  @HasUniqueProductIds()
  items: OrderItemDto[]

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress: ShippingAddressDto

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  subtotal: number

  // Optional: the server prices shipping from shippingMethod. When sent, it must match
  // the server value, so a stale or tampered cart fails loudly instead of underpaying (#816).
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  shippingCost?: number

  // Absent = standard, so web builds from before #816 still price correctly.
  @IsIn(SHIPPING_METHOD_IDS)
  @IsOptional()
  shippingMethod?: ShippingMethodId

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  total: number

  /**
   * Loyalty points the buyer chose to redeem at checkout. Server re-validates
   * against the user's current balance and the per-order cap before applying —
   * clients can't claim more points than they have.
   */
  @IsInt()
  @Min(0)
  @IsOptional()
  loyaltyPointsToRedeem?: number

  /**
   * Discount code the buyer entered at checkout. Server re-validates the code
   * (existence, active, expiry, min-order, usage cap) before applying — never
   * trust the client's computed discount amount.
   */
  @IsString()
  @Length(1, 30)
  @IsOptional()
  discountCode?: string

  @IsString()
  @MaxLength(50)
  @IsOptional()
  source?: string

  // Gift / handwritten note — 500-char cap matches the DB column (#521).
  @IsString()
  @MaxLength(500)
  @IsOptional()
  orderNote?: string

  // Free gift-wrap toggle (#474).
  @IsBoolean()
  @IsOptional()
  isGiftWrapped?: boolean

  // "Ship as a gift" — tells whoever packs the order to leave prices out of
  // the box (no automated packing-slip generation exists yet; this is the
  // actionable signal the admin order detail surfaces) (#474).
  @IsBoolean()
  @IsOptional()
  hideGiftPrices?: boolean
}
