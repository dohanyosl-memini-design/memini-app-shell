import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * Ki hajtja végre éppen a műveletet? Az MCP-kérés hitelesítése után az azonosságot
 * ide tesszük, így a mélyebb rétegek (életciklus, pénzügy, naplózás) is az igazi
 * szereplőt kapják meg — nem egy beégetett nevet.
 *
 *   human  — bejelentkezett ember (a webes felületen)
 *   agent  — ágens-kulcs (pl. "Gabi GPT"); mindig egy ember nevében dolgozik
 *   legacy — a régi közös MCP_SECRET; ez Arthur, amíg át nem állunk az egyedi kulcsokra
 */
export type Level = 'none' | 'read' | 'write'
export const AREAS = ['crm', 'sales', 'tasks', 'email', 'marketing', 'knowledge', 'finance', 'admin'] as const
export type Area = (typeof AREAS)[number]
export type Perms = Record<Area, Level>

export interface Identity {
  kind: 'human' | 'agent' | 'legacy'
  /** A naplóba kerülő, emberileg olvasható név. */
  label: string
  userId?: string
  keyId?: string
  keyName?: string
  ownerName?: string
  perms: Perms
}

const als = new AsyncLocalStorage<Identity>()

export function runAs<T>(identity: Identity, fn: () => T): T {
  return als.run(identity, fn)
}

export function currentIdentity(): Identity | undefined {
  return als.getStore()
}

/** A naplóba írandó szereplő; ha nincs kontextus, az átmeneti alapértelmezés 'Arthur'. */
export function currentActor(fallback = 'Arthur'): string {
  return als.getStore()?.label ?? fallback
}

export { AGENT_MARK, agentLabel, isAgentActor } from './actorLabel'
