import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin, currentUser } from '@/lib/apiAuth'
import { generateKey, sanitizePerms, userPerms, agentPerms } from '@/lib/access'

export const dynamic = 'force-dynamic'

const view = (k: {
  id: string; name: string; keyPrefix: string; ownerId: string; permissions: unknown; readOnly: boolean
  allowQueryKey: boolean; expiresAt: Date | null; revokedAt: Date | null; lastUsedAt: Date | null
  useCount: number; createdAt: Date; owner: { name: string; role: string; permissions: unknown }
}) => ({
  id: k.id, name: k.name, keyPrefix: k.keyPrefix, ownerId: k.ownerId, ownerName: k.owner.name,
  permissions: k.permissions, readOnly: k.readOnly, allowQueryKey: k.allowQueryKey,
  expiresAt: k.expiresAt, revokedAt: k.revokedAt, lastUsedAt: k.lastUsedAt, useCount: k.useCount, createdAt: k.createdAt,
  effective: agentPerms(userPerms(k.owner.role, k.owner.permissions), k.permissions, k.readOnly),
})

export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  const keys = await prisma.agentKey.findMany({ orderBy: { createdAt: 'desc' }, include: { owner: true } })
  return NextResponse.json(keys.map(view))
}

/** Új ágens-kulcs. A nyers kulcs CSAK ebben a válaszban látszik — utána nem kérhető le. */
export async function POST(request: NextRequest) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await request.json().catch(() => null) as {
    name?: string; ownerId?: string; permissions?: unknown; readOnly?: boolean
    allowQueryKey?: boolean; expiresInDays?: number
  } | null
  const name = body?.name?.trim()
  if (!name || name.length > 60) return NextResponse.json({ error: 'A név kötelező (legfeljebb 60 karakter).' }, { status: 400 })
  if (!body?.ownerId) return NextResponse.json({ error: 'A tulajdonos (ownerId) kötelező.' }, { status: 400 })
  const owner = await prisma.user.findUnique({ where: { id: body.ownerId } })
  if (!owner || !owner.active) return NextResponse.json({ error: 'A tulajdonos nem található vagy inaktív.' }, { status: 400 })
  const days = body.expiresInDays
  if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 3650)) {
    return NextResponse.json({ error: 'A lejárat 1–3650 nap lehet.' }, { status: 400 })
  }
  const me = await currentUser()
  const k = generateKey()
  const row = await prisma.agentKey.create({
    data: {
      name, ownerId: owner.id, keyHash: k.hash, keyPrefix: k.prefix,
      permissions: (sanitizePerms(body.permissions) ?? undefined) as never,
      readOnly: !!body.readOnly, allowQueryKey: !!body.allowQueryKey,
      expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null,
      createdById: me?.id ?? null,
    },
    include: { owner: true },
  })
  return NextResponse.json({ ...view(row), key: k.key }, { status: 201 })
}
