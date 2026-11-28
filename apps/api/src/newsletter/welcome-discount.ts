// Mirrors apps/web/src/lib/newsletter/welcome-discount.ts — the code the
// newsletter form shows must be a real Discount row in the DB for checkout
// to accept it (#467).
export const NEWSLETTER_DISCOUNT_CODE = 'WELCOME10'
export const NEWSLETTER_DISCOUNT_PERCENT = 10
// $30 — low enough to apply to an entry-level piece, high enough to avoid
// margin damage on single-earring orders.
export const NEWSLETTER_DISCOUNT_MIN_ORDER_CENTS = 3000
