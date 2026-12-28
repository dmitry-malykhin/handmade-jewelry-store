'use client'

import Script from 'next/script'
import { useIsSecretBearingPage } from '@/hooks/useIsSecretBearingPage'
import { useMarketingConsent } from '@/store/cookie-consent.store'

interface PinterestTagProps {
  tagId: string
  nonce?: string
}

// lazyOnload: Pinterest Tag is not needed before `window.load` — page_visit
// still fires reliably from the deferred script.
export function PinterestTag({ tagId, nonce }: PinterestTagProps) {
  const hasMarketingConsent = useMarketingConsent()
  // The tag reads location.href itself, and this page's URL holds a token (#819).
  const isSecretBearingPage = useIsSecretBearingPage()

  if (!hasMarketingConsent || isSecretBearingPage) return null

  return (
    <Script id="pinterest-tag" strategy="lazyOnload" nonce={nonce}>
      {`
        !function(e){if(!window.pintrk){window.pintrk=function(){window.pintrk.queue.push(
        Array.prototype.slice.call(arguments))};var n=window.pintrk;n.queue=[],n.version="3.0";
        var t=document.createElement("script");t.async=!0,t.src=e;
        var r=document.getElementsByTagName("script")[0];
        r.parentNode.insertBefore(t,r)}}("https://s.pinimg.com/ct/core.js");
        pintrk('load', '${tagId}');
        pintrk('page');
      `}
    </Script>
  )
}
