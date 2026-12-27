import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import messages from '../../../../../../../../messages/en.json'
import type { OrderItem } from '@/lib/api/orders'
import { ConfirmationOrderItems } from '../confirmation-order-items'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockOrderItems: OrderItem[] = [
  {
    id: 'item_1',
    productId: 'prod_1',
    quantity: 2,
    price: 24.99,
    productSnapshot: {
      title: 'Beaded Amazonite Bracelet',
      slug: 'beaded-amazonite-bracelet',
      image: undefined,
    },
  },
  {
    id: 'item_2',
    productId: 'prod_2',
    quantity: 1,
    price: 49.99,
    productSnapshot: {
      title: 'Sterling Silver Ring',
      slug: 'sterling-silver-ring',
      image: 'https://placehold.co/600x600',
    },
  },
]

function renderWithIntl(component: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {component}
    </NextIntlClientProvider>,
  )
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('confirmation-order-items')
  await $allureSeverity('normal')
})

describe('ConfirmationOrderItems', () => {
  it('renders all order items', () => {
    renderWithIntl(<ConfirmationOrderItems items={mockOrderItems} />)
    expect(screen.getByText('Beaded Amazonite Bracelet')).toBeInTheDocument()
    expect(screen.getByText('Sterling Silver Ring')).toBeInTheDocument()
  })

  it('shows item quantity', () => {
    renderWithIntl(<ConfirmationOrderItems items={mockOrderItems} />)
    expect(screen.getByText('Qty: 2')).toBeInTheDocument()
    expect(screen.getByText('Qty: 1')).toBeInTheDocument()
  })

  it('shows line total (price × quantity)', () => {
    renderWithIntl(<ConfirmationOrderItems items={mockOrderItems} />)
    // item_1: 24.99 × 2 = $49.98
    expect(screen.getByText('$49.98')).toBeInTheDocument()
    // item_2: 49.99 × 1 = $49.99
    expect(screen.getByText('$49.99')).toBeInTheDocument()
  })

  it('renders a product image when the snapshot has one', () => {
    renderWithIntl(<ConfirmationOrderItems items={mockOrderItems} />)
    const image = screen.getByAltText('Sterling Silver Ring')
    expect(image).toBeInTheDocument()
  })

  it('renders a placeholder when the snapshot has no image', () => {
    renderWithIntl(<ConfirmationOrderItems items={[mockOrderItems[0]!]} />)
    expect(screen.queryByAltText('Beaded Amazonite Bracelet')).not.toBeInTheDocument()
    // placeholder monogram is rendered
    expect(screen.getByAltText('Senichka')).toBeInTheDocument()
  })

  it('renders the placeholder for a legacy snapshot image from a foreign host (#762)', () => {
    const legacyOrderItem = {
      ...mockOrderItems[1]!,
      productSnapshot: {
        ...mockOrderItems[1]!.productSnapshot,
        image: 'https://evil.example/p.png',
      },
    }
    renderWithIntl(<ConfirmationOrderItems items={[legacyOrderItem]} />)
    expect(screen.queryByAltText('Sterling Silver Ring')).not.toBeInTheDocument()
    expect(screen.getByAltText('Senichka')).toBeInTheDocument()
  })
})
