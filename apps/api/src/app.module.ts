import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ScheduleModule } from '@nestjs/schedule'
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import type { Redis } from 'ioredis'
import { CacheModule } from './cache/cache.module'
import { FailOpenThrottlerStorage } from './cache/fail-open-throttler-storage'
import { REDIS_CLIENT } from './cache/redis-client'
import { SentryModule } from '@sentry/nestjs/setup'
import { AddressesModule } from './addresses/addresses.module'
import { AdminModule } from './admin/admin.module'
import { AdminAuditModule } from './admin-audit/admin-audit.module'
import { AnalyticsModule } from './analytics/analytics.module'
import { AuthModule } from './auth/auth.module'
import { CategoriesModule } from './categories/categories.module'
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware'
import { ContactModule } from './contact/contact.module'
import { CurrencyModule } from './currency/currency.module'
import { DiscountsModule } from './discounts/discounts.module'
import { HealthModule } from './health/health.module'
import { LoggerModule } from './logger/logger.module'
import { LoyaltyModule } from './loyalty/loyalty.module'
import { NewsletterModule } from './newsletter/newsletter.module'
import { OrdersModule } from './orders/orders.module'
import { PaymentsModule } from './payments/payments.module'
import { PrismaModule } from './prisma/prisma.module'
import { ProductsModule } from './products/products.module'
import { RetentionModule } from './retention/retention.module'
import { ReviewsModule } from './reviews/reviews.module'
import { SecurityModule } from './security/security.module'
import { ShippingModule } from './shipping/shipping.module'
import { SiteSettingsModule } from './site-settings/site-settings.module'
import { StripeModule } from './stripe/stripe.module'
import { UploadModule } from './upload/upload.module'
import { UsersModule } from './users/users.module'
import { WishlistModule } from './wishlist/wishlist.module'

@Module({
  imports: [
    // Загружает apps/api/.env в process.env автоматически при старте
    // isGlobal: true — не нужно импортировать ConfigModule в каждом модуле
    ConfigModule.forRoot({ isGlobal: true }),
    CacheModule,
    // Per-endpoint daily windows catch slow-drip that stays under the per-minute cap.
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CLIENT],
      useFactory: (redisClient: Redis | null) => ({
        // #83: with several API instances an in-memory counter lets each one allow the
        // full limit; Redis makes every instance count against the same window.
        ...(redisClient
          ? { storage: new FailOpenThrottlerStorage(new ThrottlerStorageRedisService(redisClient)) }
          : {}),
        throttlers: [
          { name: 'default', ttl: 60_000, limit: 60 },
          { name: 'contactDaily', ttl: 86_400_000, limit: 20 },
          { name: 'newsletterDaily', ttl: 86_400_000, limit: 20 },
          { name: 'discountsDaily', ttl: 86_400_000, limit: 20 },
        ],
      }),
    }),
    // LoggerModule is @Global() — provides WinstonModule logger to all modules
    LoggerModule,
    // SentryModule.forRoot() wires Sentry into NestJS request lifecycle:
    // adds transaction spans per controller method and propagates trace context.
    SentryModule.forRoot(),
    // @nestjs/schedule: enables @Cron decorators (#571 data-retention cron).
    // forRoot() with no args is enough; no clustering support is needed because
    // we run a single Fly.io machine.
    ScheduleModule.forRoot(),
    // @Global — provides AnalyticsService for server-side PostHog event capture
    AnalyticsModule,
    PrismaModule,
    UsersModule,
    AuthModule,
    AdminModule,
    AdminAuditModule,
    AddressesModule,
    ProductsModule,
    ReviewsModule,
    CategoriesModule,
    OrdersModule,
    StripeModule,
    PaymentsModule,
    UploadModule,
    ContactModule,
    CurrencyModule,
    DiscountsModule,
    LoyaltyModule,
    NewsletterModule,
    ShippingModule,
    SiteSettingsModule,
    WishlistModule,
    HealthModule,
    SecurityModule,
    RetentionModule,
  ],
  providers: [
    // Global throttler — every route rate-limited by IP unless @SkipThrottle.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggerMiddleware).forRoutes('{*path}')
  }
}
