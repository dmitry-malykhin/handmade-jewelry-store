-- Points spent on an order that was cancelled before payment go back to the buyer (#831).
ALTER TYPE "LoyaltyTransactionType" ADD VALUE 'RETURNED';
