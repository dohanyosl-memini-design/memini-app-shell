import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { areaForTool, canUseTool, agentPerms, userPerms, emptyPerms, generateKey, hashKey, isReadTool } from './access'
import { agentLabel, isAgentActor } from './actor'

const names = (file: string) =>
  Array.from(readFileSync(file, 'utf8').matchAll(/server\.tool\(\s*\n?\s*'([a-z_]+)'/g), m => m[1])

test('minden regisztrált MCP tool be van sorolva (nincs besorolatlan)', () => {
  const all = [...names('src/app/api/mcp/route.ts'), ...names('src/lib/finance/mcpTools.ts')]
  assert.ok(all.length > 120, `kevés tool-t találtam: ${all.length}`)
  const unmapped = all.filter(n => areaForTool(n) === 'admin')
  assert.deepEqual(unmapped, [], 'besorolatlan tool-ok: ' + unmapped.join(', '))
})

test('besorolás: példák', () => {
  assert.equal(areaForTool('list_invoices'), 'sales')
  assert.equal(areaForTool('update_company'), 'crm')
  assert.equal(areaForTool('list_reorder_due'), 'crm')
  assert.equal(areaForTool('create_email_draft'), 'email')
  assert.equal(areaForTool('mark_lead_email_sent'), 'crm')
  assert.equal(areaForTool('approve_financial_batch'), 'finance')
  assert.equal(areaForTool('set_primary_image'), 'marketing')
  assert.equal(areaForTool('valami_uj_tool'), 'admin') // zárva bukás
})

test('olvasó/író megkülönböztetés', () => {
  const p = { ...emptyPerms('none'), crm: 'read' as const }
  assert.ok(canUseTool(p, 'list_companies'))
  assert.ok(!canUseTool(p, 'update_company'))
  assert.ok(!canUseTool(p, 'list_invoices'))
  assert.ok(isReadTool('get_stats') && !isReadTool('log_decision'))
})

test('user alapértelmezés: pénzügy tiltva; admin mindent', () => {
  assert.equal(userPerms('user', null).finance, 'none')
  assert.equal(userPerms('user', null).crm, 'write')
  assert.equal(userPerms('admin', { crm: 'none' }).crm, 'write')
  assert.equal(userPerms('user', { crm: 'read', finance: 'write' }).crm, 'read')
})

test('ágens soha nem kaphat többet, mint a tulajdonosa', () => {
  const owner = userPerms('user', { crm: 'read' })
  const a = agentPerms(owner, { crm: 'write', finance: 'write' }, false)
  assert.equal(a.crm, 'read')
  assert.equal(a.finance, 'none')
  assert.equal(agentPerms(userPerms('admin', null), null, true).crm, 'read') // csak-olvasó kulcs
  assert.equal(agentPerms(userPerms('admin', null), { sales: 'none' }, false).sales, 'none') // szűkítés
})

test('kulcs: hash egyezik, a nyers érték nem a hash', () => {
  const k = generateKey()
  assert.ok(k.key.startsWith('mk_') && k.key.startsWith(k.prefix))
  assert.equal(hashKey(k.key), k.hash)
  assert.notEqual(k.key, k.hash)
  assert.notEqual(generateKey().key, k.key)
})

test('ágens-szereplő felismerése', () => {
  assert.ok(isAgentActor(agentLabel('Gabi GPT', 'Gabi')))
  assert.ok(isAgentActor('Arthur'))
  assert.ok(!isAgentActor('gabi@memini.test'))
  assert.equal(agentLabel('Gabi GPT', 'Gabi'), 'Gabi GPT (ágens, Gabi nevében)')
})
