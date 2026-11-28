import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/apiAuth'
import { sanitizePerms } from '@/lib/access'

export const dynamic = 'force-dynamic'

/** Kulcs módosítása: név, szűkítés, csak-olvasó, query-engedély, lejárat. A kulcs értéke nem változik. */
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await request.json().catch(() => null) as {
    name?: string; permissions?: unknown; readOnly?: boolean; allowQueryKey?: boolean; expiresInDays?: number | null
  } | null
  if (!body) return NextResponse.json({ error: 'Hibás kérés.' }, { status: 400 })
  const key = await prisma.agentKey.findUnique({ where: { id: params.id } })
  if (!key) return NextResponse.json({ error: 'Nincs ilyen kulcs.' }, { status: 404 })
  if (key.revokedAt) return NextResponse.json({ error: 'A visszavont kulcs nem módosítható.' }, { status: 400 })
  const data: Record<string, unknown> = {}
  if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 60)
  if ('permissions' in body) data.permissions = sanitizePerms(body.permissions) ?? Prisma.DbNull
  if (typeof body.readOnly === 'boolean') data.readOnly = body.readOnly
  if (typeof body.allowQueryKey === 'boolean') data.allowQueryKey = body.allowQueryKey
  if ('expiresInDays' in body) {
    const d = body.expiresInDays
    data.expiresAt = d == null ? null : (Number.isInteger(d) && d >= 1 && d <= 3650 ? new Date(Date.now() + d * 86_400_000) : key.expiresAt)
  }
  await prisma.agentKey.update({ where: { id: key.id }, data: data as never })
  return NextResponse.json({ ok: true })
}

/** Visszavonás: azonnal érvényes, a sor megmarad a nyomon követhetőség miatt. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const key = await prisma.agentKey.findUnique({ where: { id: params.id } })
  if (!key) return NextResponse.json({ error: 'Nincs ilyen kulcs.' }, { status: 404 })
  if (!key.revokedAt) await prisma.agentKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } })
  return NextResponse.json({ ok: true })
}
