#!/usr/bin/env node
// Minimal psql stand-in for machines without libpq (#805): runs the LAST argument as SQL
// against DATABASE_URL through the API's Prisma client, so `psql -v ON_ERROR_STOP=1 -qtAc
// "<sql>"` call sites work unchanged with PSQL="node scripts/ops/prisma-sql.mjs".
// SELECT prints rows as `a|b|c`, like psql -tA; anything else prints nothing.
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const requireFromApi = createRequire(path.join(repositoryRoot, 'apps/api/package.json'))
const { PrismaClient } = requireFromApi('@prisma/client')

const sqlStatement = process.argv.at(-1)
const databaseUrl = process.env.DATABASE_URL
if (!sqlStatement || !databaseUrl) {
  console.error('usage: DATABASE_URL=... prisma-sql.mjs [psql flags] "<sql>"')
  process.exit(2)
}

const prismaClient = new PrismaClient({ datasourceUrl: databaseUrl })
try {
  if (/^\s*(select|with)\b/i.test(sqlStatement)) {
    const resultRows = await prismaClient.$queryRawUnsafe(sqlStatement)
    for (const resultRow of resultRows) {
      const printedValues = Object.values(resultRow).map((columnValue) =>
        columnValue instanceof Date ? columnValue.toISOString() : String(columnValue),
      )
      console.log(printedValues.join('|'))
    }
  } else {
    await prismaClient.$executeRawUnsafe(sqlStatement)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally {
  await prismaClient.$disconnect()
}
