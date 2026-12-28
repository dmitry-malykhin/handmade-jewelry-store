'use client'

import Script from 'next/script'
import { useIsSecretBearingPage } from '@/hooks/useIsSecretBearingPage'
import { useMarketingConsent } from '@/store/cookie-consent.store'

interface FacebookPixelProps {
  pixelId: string
  nonce?: string
}

// lazyOnload: FB Pixel is not needed on LCP path — deferring until `window.load`
// shaves ~50-100 KiB of blocking JS off first paint.
export function FacebookPixel({ pixelId, nonce }: FacebookPixelProps) {
  const hasMarketingConsent = useMarketingConsent()
  // The tag reads location.href itself, and this page's URL holds a token (#819).
  const isSecretBearingPage = useIsSecretBearingPage()

  if (!hasMarketingConsent || isSecretBearingPage) return null

  return (
    <Script id="fb-pixel" strategy="lazyOnload" nonce={nonce}>
      {`
        !function(f,b,e,v,n,t,s)
        {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
        n.callMethod.apply(n,arguments):n.queue.push(arguments)};
        if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
        n.queue=[];t=b.createElement(e);t.async=!0;
        t.src=v;s=b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t,s)}(window, document,'script',
        'https://connect.facebook.net/en_US/fbevents.js');
        fbq('init', '${pixelId}');
        fbq('track', 'PageView');
      `}
    </Script>
  )
}
