/** Az MCP-végpont azonosítása és jogosultság-szűrése — adatbázis nélkül (a kulcs-tábla le van cserélve). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKey } from './access'

process.env.MCP_SECRET = 'testsecret-testsecret'
process.env.DATABASE_URL ??= 'postgresql://x@localhost:1/x'
process.env.DIRECT_URL ??= process.env.DATABASE_URL

/* eslint-disable @typescript-eslint/no-explicit-any */
const rows: Record<string, any> = {}
const mk = (over: any = {}) => {
  const k = generateKey()
  rows[k.hash] = {
    id: 'k1', name: 'Gabi GPT', ownerId: 'u1', keyHash: k.hash, permissions: null, readOnly: false,
    allowQueryKey: false, expiresAt: null, revokedAt: null, lastUsedAt: new Date(),
    owner: { name: 'Gabi', role: 'user', permissions: null, active: true }, ...over,
  }
  return k.key
}

async function listTools(key: string | null, via: 'header' | 'query' = 'header') {
  const { prisma } = await import('./prisma')
  ;(prisma as any).agentKey = { findUnique: async ({ where }: any) => rows[where.keyHash] ?? null, update: async () => ({}) }
  const { POST } = await import('../app/api/mcp/route')
  const { NextRequest } = await import('next/server')
  const url = 'http://localhost/api/mcp' + (key && via === 'query' ? `?key=${key}` : '')
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  if (key && via === 'header') headers['x-api-key'] = key
  const r = await POST(new NextRequest(url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) }))
  const names = r.status === 200 ? ((await r.json()).result.tools as any[]).map(t => t.name as string) : []
  return { status: r.status, names }
}

test('kulcs nélkül és hibás kulccsal 401', async () => {
  assert.equal((await listTools(null)).status, 401)
  assert.equal((await listTools('nope')).status, 401)
  assert.equal((await listTools('mk_deadbeef_zzz')).status, 401)
})

test('régi közös kulcs: minden tool (átmeneti Arthur)', async () => {
  const r = await listTools('testsecret-testsecret')
  assert.equal(r.status, 200)
  assert.ok(r.names.length > 130 && r.names.includes('list_financial_documents'))
})

test('sima felhasználó ágense: nincs pénzügy, van írás a többin', async () => {
  const r = await listTools(mk())
  assert.equal(r.names.filter(n => /financial|^import_/.test(n)).length, 0)
  assert.ok(r.names.includes('create_company'))
})

test('csak-olvasó kulcs csak olvasó toolokat kap', async () => {
  const r = await listTools(mk({ readOnly: true }))
  assert.ok(r.names.length > 30 && r.names.every(n => /^(list|get|search|find)_/.test(n)))
})

test('szűkített kulcs: a tiltott terület nem látszik, az olvasható csak olvasható', async () => {
  const r = await listTools(mk({ permissions: { crm: 'read', sales: 'none' } }))
  assert.ok(!r.names.includes('list_invoices'))
  assert.ok(r.names.includes('list_companies') && !r.names.includes('update_company'))
})

test('a kulcs nem kaphat többet, mint a tulajdonosa', async () => {
  const r = await listTools(mk({ permissions: { finance: 'write' } }))
  assert.equal(r.names.filter(n => /financial/.test(n)).length, 0) // a tulajdonosnak nincs pénzügyi joga
  const admin = await listTools(mk({ owner: { name: 'Laci', role: 'admin', permissions: null, active: true } }))
  assert.ok(admin.names.includes('list_financial_documents'))
})

test('visszavont, lejárt kulcs és inaktív tulajdonos: 401', async () => {
  assert.equal((await listTools(mk({ revokedAt: new Date() }))).status, 401)
  assert.equal((await listTools(mk({ expiresAt: new Date(Date.now() - 1000) }))).status, 401)
  assert.equal((await listTools(mk({ owner: { name: 'x', role: 'user', permissions: null, active: false } }))).status, 401)
})

test('URL-kulcs (?key=) csak ha a kulcs engedélyezi', async () => {
  assert.equal((await listTools(mk(), 'query')).status, 401)
  assert.equal((await listTools(mk({ allowQueryKey: true }), 'query')).status, 200)
})
