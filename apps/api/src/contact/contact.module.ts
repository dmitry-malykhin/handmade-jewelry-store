import { Module } from '@nestjs/common'
import { TurnstileGuard } from '../common/security/turnstile/turnstile.guard'
import { TurnstileVerifier } from '../common/security/turnstile/turnstile-verifier'
import { EmailModule } from '../email/email.module'
import { ContactMessageDedupStore } from './contact-message-dedup.store'
import { ContactController } from './contact.controller'
import { ContactService } from './contact.service'

@Module({
  imports: [EmailModule],
  controllers: [ContactController],
  providers: [
    ContactService,
    TurnstileVerifier,
    TurnstileGuard,
    // Factory, not a class provider: the store's `ttlMs: number` constructor parameter
    // would make Nest try to inject `Number` and the app would fail to boot (#728).
    { provide: ContactMessageDedupStore, useFactory: () => new ContactMessageDedupStore() },
  ],
})
export class ContactModule {}
