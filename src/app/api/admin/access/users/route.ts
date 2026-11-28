import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/apiAuth'
import { userPerms, sanitizePerms, defaultPermsForRole } from '@/lib/access'

export const dynamic = 'force-dynamic'

/** Felhasználók és jogaik (csak admin). */
export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  const users = await prisma.user.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, role: true, active: true, permissions: true },
  })
  return NextResponse.json(users.map(u => ({
    ...u,
    effective: userPerms(u.role, u.permissions),
    defaults: defaultPermsForRole(u.role),
  })))
}

/** Egy felhasználó területenkénti jogainak beállítása. `permissions: null` = vissza az alapértelmezésre. */
export async function PATCH(request: NextRequest) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await request.json().catch(() => null) as { userId?: string; permissions?: unknown } | null
  if (!body?.userId) return NextResponse.json({ error: 'userId kötelező.' }, { status: 400 })
  const user = await prisma.user.findUnique({ where: { id: body.userId } })
  if (!user) return NextResponse.json({ error: 'Nincs ilyen felhasználó.' }, { status: 404 })
  if (user.role === 'admin') return NextResponse.json({ error: 'Az admin jogai nem szűkíthetők.' }, { status: 400 })
  const perms = sanitizePerms(body.permissions)
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { permissions: perms ?? Prisma.DbNull },
  })
  return NextResponse.json({ id: updated.id, effective: userPerms(updated.role, perms) })
}
