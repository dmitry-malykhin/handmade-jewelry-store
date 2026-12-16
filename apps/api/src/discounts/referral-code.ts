// Mirrors apps/web/src/lib/referral/referral-discount.ts — the code the
// post-purchase referral card shows must be a real Discount row in the DB
// for checkout to accept it (#470).
export const REFERRAL_DISCOUNT_CODE = 'FRIEND10'
export const REFERRAL_DISCOUNT_PERCENT = 10
// $30 — same floor as the newsletter code; low enough for an entry piece,
// high enough to avoid margin damage on single-earring orders.
export const REFERRAL_DISCOUNT_MIN_ORDER_CENTS = 3000
