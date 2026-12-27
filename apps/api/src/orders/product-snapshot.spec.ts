import { buildProductSnapshot } from './product-snapshot'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/orders')
  await $allureSubSuite('product-snapshot')
  await $allureSeverity('critical')
})

describe('buildProductSnapshot', () => {
  it('takes title, slug, sku and the first image from the product row', () => {
    expect(
      buildProductSnapshot({
        title: 'Moonstone Ring',
        slug: 'moonstone-ring',
        sku: 'MR-7',
        images: ['https://cdn.example/front.jpg', 'https://cdn.example/back.jpg'],
      }),
    ).toEqual({
      title: 'Moonstone Ring',
      slug: 'moonstone-ring',
      sku: 'MR-7',
      image: 'https://cdn.example/front.jpg',
    })
  })

  it('omits sku and image when the product has none', () => {
    expect(
      buildProductSnapshot({ title: 'Bracelet', slug: 'bracelet', sku: null, images: [] }),
    ).toEqual({ title: 'Bracelet', slug: 'bracelet' })
  })
})
