export type { MeasurementSystem } from './measurementConverter'
export {
  PASSWORD_BREACHED_ERROR_CODE,
  PASSWORD_COMPLEXITY_PATTERN,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  getUtf8ByteLength,
} from './password-rules'
export {
  DEVELOPMENT_ENVIRONMENT,
  PRODUCTION_ENVIRONMENT,
  resolveDeploymentEnvironment,
} from './deployment-environment'
export type { DeploymentEnvironmentInput } from './deployment-environment'
export { resolveSentryRuntimeConfig } from './sentry-runtime-config'
export type { SentryRuntimeConfig, SentryRuntimeInput } from './sentry-runtime-config'
export { convertLength } from './measurementConverter'
export {
  DEFAULT_SHIPPING_METHOD_ID,
  FREE_STANDARD_SHIPPING_THRESHOLD_CENTS,
  SHIPPING_METHOD_IDS,
  SHIPPING_RATES,
  calculateShippingCostCents,
  findShippingRate,
  isShippingMethodId,
} from './shipping-rates'
export type { ShippingMethodId, ShippingRate } from './shipping-rates'

export type { DisplayCurrency } from './formatCurrencyPrice'
export {
  SUPPORTED_DISPLAY_CURRENCIES,
  isDisplayCurrency,
  formatCurrencyPrice,
} from './formatCurrencyPrice'

export type StockType = 'IN_STOCK' | 'MADE_TO_ORDER' | 'ONE_OF_A_KIND'

export type ProductStatus = 'ACTIVE' | 'DRAFT' | 'ARCHIVED'

export interface Category {
  id: string
  name: string
  slug: string
  description?: string | null
}

export interface CategoryWithCount extends Category {
  _count: { products: number }
}

export interface Product {
  id: string
  title: string
  description: string
  price: string // Prisma Decimal → string in JSON
  stock: number
  images: string[]
  slug: string
  sku: string | null
  weight: number | null
  material: string | null
  avgRating: number
  reviewCount: number
  status: ProductStatus
  stockType: StockType
  productionDays: number
  lengthCm: number | null
  widthCm: number | null
  heightCm: number | null
  diameterCm: number | null
  weightGrams: number | null
  beadSizeMm: number | null
  categoryId: string
  category: Pick<Category, 'name' | 'slug'>
  createdAt: string
  updatedAt: string
}

export interface ProductsResponse {
  data: Product[]
  meta: {
    totalCount: number
    page: number
    limit: number
    totalPages: number
  }
}

export interface CartItem {
  productId: string
  slug: string
  title: string
  price: number
  image: string
  quantity: number
  // Optional — older persisted carts (pre-field) must stay valid.
  productionDays?: number
}

// Product data frozen on an order line at purchase time. Built by the API from the product
// row, never accepted from the client (#762): it is rendered in e-mails and the admin UI.
export interface ProductSnapshot {
  title: string
  slug: string
  sku?: string
  image?: string
}

export type UserRole = 'customer' | 'admin'

export interface UserProfile {
  id: string
  email: string
  name: string | null
  role: UserRole
  avatarUrl: string | null
}

export interface AdminStats {
  productCount: number
  orderCount: number
  totalRevenueCents: number
}

// Admin dashboard "what needs attention today" widget (#479).
export interface AdminInbox {
  newPaidOrdersCount: number
  overdueProductionCount: number
  pendingReviewsCount: number
  lowStockCount: number
  draftProductsCount: number
}

export type RevenueChartPeriod = '7d' | '30d' | '90d' | '1y'

export interface RevenueChartDataPoint {
  date: string
  revenueCents: number
}

export interface RevenueStats {
  totalRevenueCents: number
  orderCount: number
  avgOrderValueCents: number
  chartData: RevenueChartDataPoint[]
}

export interface TopProductRow {
  productId: string
  slug: string
  title: string
  image: string | null
  unitsSold: number
  revenueCents: number
  avgRating: number
  reviewCount: number
}

export type OrderStatusForBreakdown =
  | 'PENDING'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  | 'ON_HOLD'

export interface OrderStatusBreakdownRow {
  status: OrderStatusForBreakdown
  count: number
}

export interface KeyMetrics {
  newCustomers: number
  returningCustomers: number
  refundRatePercent: number
  avgDaysOrderToDelivery: number
}
