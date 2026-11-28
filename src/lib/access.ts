import { createHash, randomBytes } from 'node:crypto'
import { AREAS, type Area, type Level, type Perms } from './actor'

/**
 * Jogosultság-modell. Területek × szintek (none < read < write).
 * A tool-ok területét a nevük alapján határozzuk meg; ami egyik szabályra sem
 * illik, az `admin` területre kerül — ZÁRVA BUKÁS: egy új, be nem sorolt tool
 * alapból csak adminnak (vagy a régi közös kulcsnak) érhető el.
 */

const RANK: Record<Level, number> = { none: 0, read: 1, write: 2 }
export const LEVELS: Level[] = ['none', 'read', 'write']

export const AREA_LABEL: Record<Area, string> = {
  crm: 'Cégek, kontaktok, üzletek',
  sales: 'Ajánlatok, rendelések, számlák, termékek, beszerzés',
  tasks: 'Feladatok, célok, napi összegzések',
  email: 'Levelek és tervezetek',
  marketing: 'Marketing és tartalom',
  knowledge: 'Tudásbázis, memória, döntések',
  finance: 'Pénzügyi dokumentumtár',
  admin: 'Egyéb / besorolatlan (csak admin)',
}

const TOOL_RULES: Array<[RegExp, Area]> = [
  [/financial|import_status|import_errors|approval_grants|^import_/, 'finance'],
  [/marketing|content_|image/, 'marketing'],
  [/lead_email|email_sequence/, 'crm'],                  // lead-levelezés a cég folyamatának része
  [/email/, 'email'],                                    // list_*_emails, search_emails, create_email_draft, get_email_thread
  [/memor|brain|^log_|^get_(setbacks|opportunities|open_loops)$|^close_open_loop$|knowledge/, 'knowledge'],
  [/task|goal|daily_|progress_report|executive_summary/, 'tasks'],
  [/compan|contact|cemetery|lifecycle|deal|funnel|reorder|lead_email|activit/, 'crm'],
  [/invoice|delivery_note|order|quote|pricelist|product|stock|carrier|supplier|expense|mnb_rate|^get_stats$/, 'sales'],
]

export function areaForTool(name: string): Area {
  for (const [re, area] of TOOL_RULES) if (re.test(name)) return area
  return 'admin'
}

export function isReadTool(name: string): boolean {
  return /^(list|get|search|find)_/.test(name)
}

export function emptyPerms(level: Level = 'none'): Perms {
  return Object.fromEntries(AREAS.map(a => [a, level])) as Perms
}

/** Szerepkör szerinti alapértelmezés, ha a felhasználónak nincs külön beállítása. */
export function defaultPermsForRole(role: string | null | undefined): Perms {
  if (role === 'admin') return emptyPerms('write')
  return { ...emptyPerms('write'), finance: 'none', admin: 'none' }
}

function parsePerms(raw: unknown): Partial<Perms> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Partial<Perms> = {}
  for (const a of AREAS) {
    const v = (raw as Record<string, unknown>)[a]
    if (v === 'none' || v === 'read' || v === 'write') out[a] = v
  }
  return out
}

/** Egy ember tényleges jogai: a megadott beállítás felülírja a szerepkör-alapot. Admin mindig mindent. */
export function userPerms(role: string | null | undefined, raw: unknown): Perms {
  if (role === 'admin') return emptyPerms('write')
  return { ...defaultPermsForRole(role), ...parsePerms(raw) }
}

const minLevel = (a: Level, b: Level): Level => (RANK[a] <= RANK[b] ? a : b)

/**
 * Egy ágens-kulcs tényleges joga = a tulajdonos joga ∩ a kulcs saját szűkítése.
 * A kulcs soha nem kaphat többet, mint az őt birtokló ember. Csak-olvasó kulcs
 * legfeljebb `read` szintet kaphat.
 */
export function agentPerms(owner: Perms, keyRaw: unknown, readOnly: boolean): Perms {
  const key = parsePerms(keyRaw)
  const out = emptyPerms()
  for (const a of AREAS) {
    let lv = minLevel(owner[a], key[a] ?? 'write')
    if (readOnly) lv = minLevel(lv, 'read')
    out[a] = lv
  }
  return out
}

export function canUseTool(perms: Perms, toolName: string): boolean {
  const need: Level = isReadTool(toolName) ? 'read' : 'write'
  return RANK[perms[areaForTool(toolName)]] >= RANK[need]
}

// ─── Kulcsok ───────────────────────────────────────────────────────────────

export const KEY_PREFIX = 'mk_'

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

/** Új kulcs: a nyers érték CSAK ekkor látszik, utána nem állítható vissza. */
export function generateKey(): { key: string; prefix: string; hash: string } {
  const id = randomBytes(4).toString('hex')
  const key = `${KEY_PREFIX}${id}_${randomBytes(32).toString('base64url')}`
  return { key, prefix: `${KEY_PREFIX}${id}`, hash: hashKey(key) }
}

export function looksLikeAgentKey(key: string): boolean {
  return key.startsWith(KEY_PREFIX)
}

/** Külső bemenet (admin felület) → tiszta jogosultság-térkép, vagy null ("nincs külön beállítás"). */
export function sanitizePerms(raw: unknown): Partial<Perms> | null {
  if (raw === null || raw === undefined) return null
  const p = parsePerms(raw)
  return Object.keys(p).length ? p : null
}
