import type { ProductSnapshot, ShippingMethodId } from '@jewelry/shared'
import { apiClient } from './client'
import { downloadCsv } from './csv-download'
import { toQueryString } from './query-string'

export interface ShippingAddress {
  fullName: string
  addressLine1: string
  addressLine2?: string
  city: string
  state?: string
  postalCode: string
  country: string
  phone?: string
}

export interface OrderItemPayload {
  productId: string
  quantity: number
  price: number
}

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT'

export interface CreateOrderPayload {
  guestEmail?: string
  items: OrderItemPayload[]
  shippingAddress: ShippingAddress
  subtotal: number
  shippingCost: number
  // API computes shipping from this id and rejects a shippingCost that disagrees (#816).
  shippingMethod?: ShippingMethodId
  total: number
  // Server clamps to balance + 50% subtotal.
  loyaltyPointsToRedeem?: number
  // Server re-validates and computes the actual amount — client value is
  // only used to display an expected total before submitting.
  discountCode?: string
  source?: string
  // Gift / handwritten note the buyer leaves at checkout (#521). Max 500 chars.
  orderNote?: string
  // Gift options chosen at checkout (#474).
  isGiftWrapped?: boolean
  hideGiftPrices?: boolean
}

export interface CreatedOrder {
  id: string
  status: string
  total: number
  // Short-lived JWT for guest confirmation-page reads (#392). Backend also
  // accepts this token via ?token=... on GET /api/orders/:id.
  accessToken: string
}

export interface OrderItem {
  id: string
  productId: string
  quantity: number
  price: number
  productSnapshot: ProductSnapshot
  // #526: "Arriving by" estimate reads this live off the product relation —
  // null when the product was deleted after purchase.
  product?: { productionDays: number } | null
}

export interface OrderStatusHistoryEntry {
  id: string
  fromStatus: OrderStatus | null
  toStatus: OrderStatus
  note: string | null
  createdBy: string | null
  createdAt: string
}

export interface OrderPaymentInfo {
  id: string
  status: string
  amount: number
  currency: string
  stripePaymentIntentId: string | null
}

export interface OrderDetails {
  id: string
  status: OrderStatus
  subtotal: number
  shippingCost: number
  total: number
  guestEmail: string | null
  shippingAddress: ShippingAddress
  orderNote?: string | null
  // Gift options chosen at checkout (#474).
  isGiftWrapped?: boolean
  hideGiftPrices?: boolean
  items: OrderItem[]
  createdAt: string
  updatedAt: string
  // Present on the raw API response (no `select` narrowing server-side) but
  // only populated once a label is purchased — optional here, required on
  // AdminOrderDetail where the admin UI always needs to show them.
  trackingNumber?: string | null
  shippingCarrier?: string | null
}

export interface AdminOrderDetail extends OrderDetails {
  shippingCarrier: string | null
  trackingNumber: string | null
  shippedAt: string | null
  estimatedDeliveryAt: string | null
  deliveredAt: string | null
  cancelReason: string | null
  cancelNote: string | null
  refundedAt: string | null
  refundAmount: number | null
  refundReason: string | null
  refundNote: string | null
  productionStatus: 'QUEUED' | 'IN_PRODUCTION' | 'READY_TO_SHIP'
  productionNotes: string | null
  source: string | null
  statusHistory: OrderStatusHistoryEntry[]
  payment: OrderPaymentInfo | null
  easypostShipmentId: string | null
  easypostTrackerId: string | null
  labelUrl: string | null
  shippingInsuranceCents: number
  discountCode: string | null
  discountAmountCents: number | null
  discountType: DiscountType | null
}

export interface UpdateOrderTrackingPayload {
  trackingNumber: string
  shippingCarrier: string
  note?: string
}

export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  | 'ON_HOLD'

export interface AdminOrdersQueryParams {
  page?: number
  limit?: number
  status?: OrderStatus
  userId?: string
}

export interface AdminOrdersResponse {
  data: OrderDetails[]
  meta: {
    totalCount: number
    page: number
    limit: number
    totalPages: number
  }
}

export interface UpdateOrderStatusPayload {
  status: OrderStatus
  note?: string
  // #477: sent alongside status=SHIPPED so the owner never needs the
  // separate /tracking call before the customer's shipping email fires.
  trackingNumber?: string
  shippingCarrier?: string
}

interface FetchOrderByIdOptions {
  // User JWT (owner or admin) — attached as Authorization: Bearer.
  jwt?: string | null
  // Guest order-access token — sent as X-Order-Access-Token header to keep
  // it out of URLs (was ?token= — leaked to logs, session-replay, Referer).
  orderAccessToken?: string | null
}

export async function fetchOrderById(
  orderId: string,
  options: FetchOrderByIdOptions = {},
): Promise<OrderDetails> {
  const headers: Record<string, string> = {}
  if (options.jwt) headers.Authorization = `Bearer ${options.jwt}`
  if (options.orderAccessToken) headers['X-Order-Access-Token'] = options.orderAccessToken
  return apiClient<OrderDetails>(`/api/orders/${orderId}`, {
    headers: Object.keys(headers).length > 0 ? headers : undefined,
  })
}

export async function fetchMyOrders(accessToken: string): Promise<OrderDetails[]> {
  return apiClient<OrderDetails[]>('/api/orders/my', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function createOrder(
  payload: CreateOrderPayload,
  accessToken: string | null,
  // #543: client-generated UUID per submit attempt. The server collapses
  // retries carrying the same key to the already-created order.
  idempotencyKey?: string,
): Promise<CreatedOrder> {
  const headers: Record<string, string> = {}
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  return apiClient<CreatedOrder>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
    // Server derives userId from the JWT — no client-side userId in body.
    headers: Object.keys(headers).length > 0 ? headers : undefined,
  })
}

export interface AcceptOrderTermsPayload {
  termsVersion: string
  privacyVersion: string
  refundPolicyVersion: string
}

export async function acceptOrderTerms(
  orderId: string,
  payload: AcceptOrderTermsPayload,
  authOptions: { accessToken?: string | null; orderAccessToken?: string | null },
): Promise<{ id: string }> {
  const headers: Record<string, string> = {}
  if (authOptions.accessToken) headers.Authorization = `Bearer ${authOptions.accessToken}`
  if (authOptions.orderAccessToken) headers['x-order-access-token'] = authOptions.orderAccessToken
  return apiClient<{ id: string }>(`/api/orders/${orderId}/terms`, {
    method: 'POST',
    body: JSON.stringify(payload),
    headers,
  })
}

export interface AdminOrdersExportParams {
  status?: OrderStatus
  // ISO 8601, inclusive bounds on `createdAt`.
  from?: string
  to?: string
}

export async function downloadAdminOrdersCsv(
  params: AdminOrdersExportParams,
  accessToken: string,
): Promise<void> {
  await downloadCsv({
    path: `/api/admin/orders/export${toQueryString(params)}`,
    accessToken,
    filename: 'orders-export',
  })
}

export async function fetchAdminOrders(
  params: AdminOrdersQueryParams,
  accessToken: string,
): Promise<AdminOrdersResponse> {
  return apiClient<AdminOrdersResponse>(`/api/admin/orders${toQueryString(params)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function fetchAdminOrderById(
  orderId: string,
  accessToken: string,
): Promise<AdminOrderDetail> {
  return apiClient<AdminOrderDetail>(`/api/admin/orders/${orderId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function updateAdminOrderStatus(
  orderId: string,
  payload: UpdateOrderStatusPayload,
  accessToken: string,
): Promise<AdminOrderDetail> {
  return apiClient<AdminOrderDetail>(`/api/admin/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  })
}

export interface BulkShipOrdersPayload {
  shippingCarrier: string
  items: Array<{ orderId: string; trackingNumber: string }>
}

export interface BulkShipOrdersResult {
  shippedCount: number
  results: Array<{ orderId: string; success: boolean; error?: string }>
}

// #478: one post-office run ships 5-15 orders — this collects a tracking
// number per order and ships them in a single request instead of 5-15
// separate status-dropdown + tracking-form round trips.
export async function bulkShipAdminOrders(
  payload: BulkShipOrdersPayload,
  accessToken: string,
): Promise<BulkShipOrdersResult> {
  return apiClient<BulkShipOrdersResult>('/api/admin/orders/bulk-ship', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  })
}

export async function updateAdminOrderTracking(
  orderId: string,
  payload: UpdateOrderTrackingPayload,
  accessToken: string,
): Promise<AdminOrderDetail> {
  return apiClient<AdminOrderDetail>(`/api/admin/orders/${orderId}/tracking`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  })
}

export type RefundReason =
  | 'ITEM_DAMAGED'
  | 'ITEM_NOT_AS_DESCRIBED'
  | 'CUSTOMER_CHANGED_MIND'
  | 'DUPLICATE_ORDER'
  | 'OTHER'

export interface RefundOrderPayload {
  // Amount in USD. Omit for full refund of remaining amount.
  amount?: number
  reason: RefundReason
  note?: string
}

export async function refundAdminOrder(
  orderId: string,
  payload: RefundOrderPayload,
  accessToken: string,
): Promise<AdminOrderDetail> {
  return apiClient<AdminOrderDetail>(`/api/admin/orders/${orderId}/refund`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  })
}

export interface AdminRefundsQueryParams {
  // ISO 8601, inclusive bounds on `refundedAt`.
  from?: string
  to?: string
  reason?: RefundReason
  // Substring match against guest email or registered customer email.
  customer?: string
}

export async function fetchAdminRefunds(
  params: AdminRefundsQueryParams,
  accessToken: string,
): Promise<AdminOrderDetail[]> {
  return apiClient<AdminOrderDetail[]>(`/api/admin/orders/refunds${toQueryString(params)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export type ProductionStatus = 'QUEUED' | 'IN_PRODUCTION' | 'READY_TO_SHIP'

export interface ProductionQueueItem extends AdminOrderDetail {
  productionStatus: ProductionStatus
  productionNotes: string | null
  // ISO date = order.createdAt + max(productionDays across MTO items).
  productionDeadlineAt: string
  maxProductionDays: number
}

export interface UpdateProductionPayload {
  productionStatus: ProductionStatus
  productionNotes?: string
}

export async function fetchAdminProductionQueue(
  accessToken: string,
): Promise<ProductionQueueItem[]> {
  return apiClient<ProductionQueueItem[]>('/api/admin/orders/production', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export async function updateAdminOrderProduction(
  orderId: string,
  payload: UpdateProductionPayload,
  accessToken: string,
): Promise<ProductionQueueItem> {
  return apiClient<ProductionQueueItem>(`/api/admin/orders/${orderId}/production`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(payload),
  })
}
