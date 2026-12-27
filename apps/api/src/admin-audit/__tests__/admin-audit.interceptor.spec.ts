import {
  Body,
  Controller,
  INestApplication,
  Param,
  Patch,
  Post,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import * as request from 'supertest'
import { PrismaService } from '../../prisma/prisma.service'
import { AdminAuditInterceptor } from '../admin-audit.interceptor'
import { AdminAuditService } from '../admin-audit.service'
import { AuditAction } from '../audit-action.decorator'

interface FakeProductRow {
  id: string
  slug: string
  title: string
  price: string
  stock: number
}

const productRowsById = new Map<string, FakeProductRow>()
const createdAuditRows: Array<{ data: Record<string, unknown> }> = []

function pickRows(where: { id?: { in: string[] }; slug?: { in: string[] } }) {
  return [...productRowsById.values()]
    .filter((productRow) =>
      where.slug ? where.slug.in.includes(productRow.slug) : where.id?.in.includes(productRow.id),
    )
    .map((productRow) => ({ ...productRow }))
}

const fakePrismaService = {
  product: { findMany: jest.fn(async ({ where }) => pickRows(where)) },
  adminAuditLog: {
    create: jest.fn(async (createArgs: { data: Record<string, unknown> }) => {
      createdAuditRows.push(createArgs)
      return createArgs.data
    }),
  },
}

class FakeAdminSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest().user = { id: 'admin-1' }
    return true
  }
}

@Controller('probe')
class AuditProbeController {
  @AuditAction({
    action: 'product.update',
    entityType: 'Product',
    keySource: { from: 'param', name: 'slug', lookupField: 'slug' },
  })
  @Patch(':slug')
  updateProduct(@Param('slug') productSlug: string, @Body() changes: Partial<FakeProductRow>) {
    const productRow = [...productRowsById.values()].find((row) => row.slug === productSlug)
    if (!productRow) throw new Error('not found')
    Object.assign(productRow, changes)
    return productRow
  }

  @AuditAction({
    action: 'product.bulk_action',
    entityType: 'Product',
    keySource: { from: 'bodyIds', name: 'ids' },
  })
  @Patch()
  archiveProducts(@Body() bulkBody: { ids: string[] }) {
    for (const productId of bulkBody.ids) {
      const productRow = productRowsById.get(productId)
      if (productRow) productRow.stock = 0
    }
    return { updated: bulkBody.ids.length }
  }

  @AuditAction({ action: 'product.create', entityType: 'Product', keySource: { from: 'response' } })
  @Post()
  createProduct(@Body() newProduct: FakeProductRow) {
    productRowsById.set(newProduct.id, { ...newProduct })
    return newProduct
  }

  @AuditAction({
    action: 'product.fail',
    entityType: 'Product',
    keySource: { from: 'param', name: 'slug', lookupField: 'slug' },
  })
  @Post(':slug/fail')
  failingAction() {
    throw new Error('handler failed')
  }
}

function readAuditEntities(auditRowIndex: number) {
  const auditChanges = createdAuditRows[auditRowIndex]?.data.changes as {
    request: Record<string, unknown>
    entities: Array<{ entityId: string; diff: Record<string, { from: unknown; to: unknown }> }>
  }
  return auditChanges
}

describe('AdminAuditInterceptor over HTTP (#772)', () => {
  let app: INestApplication

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      controllers: [AuditProbeController],
      providers: [
        AdminAuditService,
        { provide: PrismaService, useValue: fakePrismaService },
        { provide: APP_GUARD, useClass: FakeAdminSessionGuard },
        { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
      ],
    }).compile()
    app = testingModule.createNestApplication()
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => {
    productRowsById.clear()
    createdAuditRows.length = 0
    productRowsById.set('p1', {
      id: 'p1',
      slug: 'moon-ring',
      title: 'Moon',
      price: '49.00',
      stock: 3,
    })
    productRowsById.set('p2', {
      id: 'p2',
      slug: 'sun-ring',
      title: 'Sun',
      price: '59.00',
      stock: 2,
    })
  })

  it('records a price change with the previous value, the actor and the IP prefix', async () => {
    await request(app.getHttpServer())
      .patch('/probe/moon-ring')
      .set('User-Agent', 'audit-test')
      .send({ price: '39.00' })
      .expect(200)

    expect(createdAuditRows).toHaveLength(1)
    expect(createdAuditRows[0]?.data).toEqual(
      expect.objectContaining({
        actorUserId: 'admin-1',
        action: 'product.update',
        entityType: 'Product',
        entityId: 'p1',
        userAgent: 'audit-test',
      }),
    )
    expect(createdAuditRows[0]?.data.ipPrefix).toEqual(expect.stringMatching(/x$|::\/48$/))
    expect(readAuditEntities(0).entities).toEqual([
      { entityId: 'p1', diff: { price: { from: '49.00', to: '39.00' } } },
    ])
    expect(readAuditEntities(0).request).toEqual({ price: '39.00' })
  })

  it('records one entry with a diff per product for a bulk action', async () => {
    await request(app.getHttpServer())
      .patch('/probe')
      .send({ ids: ['p1', 'p2'] })
      .expect(200)

    expect(createdAuditRows).toHaveLength(1)
    expect(createdAuditRows[0]?.data.entityId).toBeNull()
    expect(readAuditEntities(0).entities).toEqual([
      { entityId: 'p1', diff: { stock: { from: 3, to: 0 } } },
      { entityId: 'p2', diff: { stock: { from: 2, to: 0 } } },
    ])
  })

  it('records a create with every field as new', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .send({ id: 'p3', slug: 'star-ring', title: 'Star', price: '19.00', stock: 1 })
      .expect(201)

    expect(createdAuditRows[0]?.data.entityId).toBe('p3')
    expect(readAuditEntities(0).entities[0]?.diff).toEqual({
      id: { from: null, to: 'p3' },
      slug: { from: null, to: 'star-ring' },
      title: { from: null, to: 'Star' },
      price: { from: null, to: '19.00' },
      stock: { from: null, to: 1 },
    })
  })

  it('writes nothing when the admin action fails', async () => {
    await request(app.getHttpServer()).post('/probe/moon-ring/fail').expect(500)

    expect(createdAuditRows).toHaveLength(0)
  })

  it('still answers the admin when writing the audit entry fails', async () => {
    fakePrismaService.adminAuditLog.create.mockRejectedValueOnce(new Error('db down'))

    await request(app.getHttpServer()).patch('/probe/moon-ring').send({ stock: 9 }).expect(200)
  })
})
