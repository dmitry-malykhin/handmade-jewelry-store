// @nestjs/schedule ships ESM; controllers only need its decorators to be importable.
jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: new Proxy({}, { get: () => '* * * * *' }),
}))

import { readdirSync, statSync } from 'node:fs'
import * as path from 'node:path'
import { RequestMethod } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants'
import { Role } from '@prisma/client'
import { ROLES_KEY } from '../../common/decorators/roles.decorator'
import { AUDIT_ACTION_METADATA } from '../audit-action.decorator'

const API_SOURCE_ROOT = path.resolve(__dirname, '../..')
const MUTATING_METHODS = new Set([
  RequestMethod.POST,
  RequestMethod.PATCH,
  RequestMethod.PUT,
  RequestMethod.DELETE,
])
// Admin endpoints that change no stored business data.
const UNAUDITED_ADMIN_MUTATIONS = new Set(['UploadController.generatePresignedUrl'])

function listControllerFiles(directoryPath: string): string[] {
  return readdirSync(directoryPath).flatMap((entryName) => {
    const entryPath = path.join(directoryPath, entryName)
    if (statSync(entryPath).isDirectory()) return listControllerFiles(entryPath)
    return entryName.endsWith('.controller.ts') ? [entryPath] : []
  })
}

function hasAdminRole(metadataTarget: object): boolean {
  const requiredRoles = Reflect.getMetadata(ROLES_KEY, metadataTarget) as Role[] | undefined
  return requiredRoles?.includes(Role.ADMIN) ?? false
}

// #772: a new admin mutation without @AuditAction would silently leave no trail.
describe('admin mutations are audited', () => {
  it('every admin POST/PATCH/PUT/DELETE handler carries @AuditAction', () => {
    const unauditedHandlers: string[] = []

    for (const controllerFile of listControllerFiles(API_SOURCE_ROOT)) {
      const controllerModule = jest.requireActual<Record<string, unknown>>(controllerFile)
      for (const exportedValue of Object.values(controllerModule)) {
        if (typeof exportedValue !== 'function') continue
        if (Reflect.getMetadata(PATH_METADATA, exportedValue) === undefined) continue

        const controllerPrototype = exportedValue.prototype as Record<string, unknown>
        for (const handlerName of Object.getOwnPropertyNames(controllerPrototype)) {
          const routeHandler = controllerPrototype[handlerName]
          if (handlerName === 'constructor' || typeof routeHandler !== 'function') continue

          const requestMethod = Reflect.getMetadata(METHOD_METADATA, routeHandler) as
            | RequestMethod
            | undefined
          if (requestMethod === undefined || !MUTATING_METHODS.has(requestMethod)) continue
          if (!hasAdminRole(routeHandler) && !hasAdminRole(exportedValue)) continue

          const handlerLabel = `${exportedValue.name}.${handlerName}`
          if (UNAUDITED_ADMIN_MUTATIONS.has(handlerLabel)) continue
          if (Reflect.getMetadata(AUDIT_ACTION_METADATA, routeHandler) === undefined) {
            unauditedHandlers.push(handlerLabel)
          }
        }
      }
    }

    expect(unauditedHandlers).toEqual([])
  })
})
