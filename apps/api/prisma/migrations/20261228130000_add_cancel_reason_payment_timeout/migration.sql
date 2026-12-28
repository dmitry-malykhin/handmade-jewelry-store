-- Unpaid orders cancelled by the hourly reaper (#607).
ALTER TYPE "CancelReason" ADD VALUE 'PAYMENT_TIMEOUT';
