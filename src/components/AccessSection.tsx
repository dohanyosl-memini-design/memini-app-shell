'use client'

import { useCallback, useEffect, useState } from 'react'
import { Copy, Check, Trash2, KeyRound } from 'lucide-react'

type Level = 'none' | 'read' | 'write'
type Perms = Record<string, Level>

const AREAS: Array<{ key: string; label: string }> = [
  { key: 'crm', label: 'Cégek, kontaktok, üzletek' },
  { key: 'sales', label: 'Ajánlatok, rendelések, számlák, termékek' },
  { key: 'tasks', label: 'Feladatok, célok, napi összegzések' },
  { key: 'email', label: 'Levelek és tervezetek' },
  { key: 'marketing', label: 'Marketing és tartalom' },
  { key: 'knowledge', label: 'Tudásbázis, memória, döntések' },
  { key: 'finance', label: 'Pénzügyi dokumentumtár' },
]
const LEVEL_LABEL: Record<Level, string> = { none: 'Tiltva', read: 'Olvasás', write: 'Írás' }

interface UserRow { id: string; name: string; email: string; role: string; active: boolean; effective: Perms }
interface KeyRow {
  id: string; name: string; keyPrefix: string; ownerId: string; ownerName: string; readOnly: boolean
  allowQueryKey: boolean; expiresAt: string | null; revokedAt: string | null; lastUsedAt: string | null
  useCount: number; effective: Perms
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString('hu-HU', { dateStyle: 'short', timeStyle: 'short' }) : '—')

function PermGrid({ value, onChange, disabled }: { value: Perms; onChange?: (a: string, l: Level) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-1.5">
      {AREAS.map(a => (
        <div key={a.key} className="flex items-center justify-between gap-3 text-sm">
          <span className="text-gray-700">{a.label}</span>
          <select
            value={value[a.key] ?? 'none'}
            disabled={disabled}
            onChange={e => onChange?.(a.key, e.target.value as Level)}
            className="border border-gray-200 rounded-lg px-2 py-1 text-sm bg-white disabled:bg-gray-50"
          >
            {(['none', 'read', 'write'] as Level[]).map(l => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
}

export default function AccessSection() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [keys, setKeys] = useState<KeyRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [newKey, setNewKey] = useState<{ name: string; key: string; query: boolean } | null>(null)
  const [copied, setCopied] = useState(false)
  const [form, setForm] = useState({ name: '', ownerId: '', readOnly: false, allowQueryKey: false, expiresInDays: '' })
  const [formPerms, setFormPerms] = useState<Perms>(Object.fromEntries(AREAS.map(a => [a.key, 'write'])) as Perms)
  const [openUser, setOpenUser] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [u, k] = await Promise.all([fetch('/api/admin/access/users'), fetch('/api/admin/access/keys')])
    if (u.status === 403 || k.status === 403) { setError('Ehhez adminisztrátori jog szükséges.'); return }
    if (!u.ok || !k.ok) { setError('Nem sikerült betölteni.'); return }
    setUsers(await u.json()); setKeys(await k.json()); setError(null)
  }, [])
  useEffect(() => { load() }, [load])

  async function saveUserPerm(u: UserRow, area: string, level: Level) {
    const next = { ...u.effective, [area]: level }
    setUsers(prev => prev.map(x => x.id === u.id ? { ...x, effective: next } : x))
    await fetch('/api/admin/access/users', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: u.id, permissions: next }),
    })
    load()
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch('/api/admin/access/keys', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.name, ownerId: form.ownerId, readOnly: form.readOnly, allowQueryKey: form.allowQueryKey,
        permissions: formPerms, expiresInDays: form.expiresInDays ? Number(form.expiresInDays) : undefined,
      }),
    })
    const data = await res.json()
    if (!res.ok) { setError(data.error ?? 'Hiba'); return }
    setNewKey({ name: data.name, key: data.key, query: data.allowQueryKey })
    setForm({ name: '', ownerId: '', readOnly: false, allowQueryKey: false, expiresInDays: '' })
    load()
  }

  async function revoke(k: KeyRow) {
    if (!confirm(`Biztosan visszavonod: "${k.name}"? A kulcs azonnal érvényét veszti.`)) return
    await fetch(`/api/admin/access/keys/${k.id}`, { method: 'DELETE' })
    load()
  }

  const endpoint = typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'
  const humans = users.filter(u => u.active)

  return (
    <div className="max-w-3xl space-y-8">
      {error && <p className="text-sm text-red-600">{error}</p>}

      <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4">
        <div>
          <h2 className="font-semibold text-gray-900 flex items-center gap-2"><KeyRound size={16} /> Ágens-kulcsok (GPT-k, Merlin, Arthur…)</h2>
          <p className="text-sm text-gray-500 mt-1">
            Minden ágens külön kulcsot kap, és egy ember nevében dolgozik. Csak azt éri el, amit az az ember, legfeljebb szűkítve.
            A naplóban az ágens neve és a tulajdonosa látszik. MCP-végpont: <code className="text-xs bg-gray-100 px-1 rounded">{endpoint}</code>
          </p>
        </div>

        {newKey && (
          <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 text-sm space-y-2">
            <p className="font-medium text-amber-900">„{newKey.name}” kulcsa — most látod utoljára, másold ki!</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all bg-white border border-amber-200 rounded px-2 py-1 text-xs">{newKey.key}</code>
              <button
                className="p-2 rounded-lg border border-amber-200 bg-white"
                onClick={async () => { await navigator.clipboard.writeText(newKey.key); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
              >{copied ? <Check size={14} /> : <Copy size={14} />}</button>
            </div>
            <p className="text-xs text-amber-800">
              Fejléc: <code>x-api-key</code> vagy <code>Authorization: Bearer …</code>
              {newKey.query && <> · URL-ben: <code>{endpoint}?key=…</code></>}
            </p>
            <button className="text-xs underline text-amber-900" onClick={() => setNewKey(null)}>Elmentettem, bezár</button>
          </div>
        )}

        <div className="divide-y divide-gray-100">
          {keys.length === 0 && <p className="text-sm text-gray-400 py-2">Még nincs egyedi kulcs.</p>}
          {keys.map(k => (
            <div key={k.id} className="py-3 flex items-start justify-between gap-3">
              <div className="text-sm min-w-0">
                <p className="font-medium text-gray-900">
                  {k.name} <span className="text-gray-400 font-normal">· {k.ownerName} nevében</span>
                  {k.revokedAt && <span className="ml-2 text-xs bg-red-50 text-red-600 px-1.5 py-0.5 rounded-full">visszavonva</span>}
                  {!k.revokedAt && k.readOnly && <span className="ml-2 text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full">csak olvasás</span>}
                  {!k.revokedAt && k.allowQueryKey && <span className="ml-2 text-xs bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded-full">URL-kulcs</span>}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  <code>{k.keyPrefix}…</code> · utoljára: {fmt(k.lastUsedAt)} · {k.useCount}× · lejár: {fmt(k.expiresAt)}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  Hozzáfér: {AREAS.filter(a => k.effective[a.key] !== 'none').map(a => `${a.label.split(',')[0]} (${k.effective[a.key] === 'read' ? 'olv.' : 'írás'})`).join(', ') || 'semmihez'}
                </p>
              </div>
              {!k.revokedAt && (
                <button onClick={() => revoke(k)} className="shrink-0 p-2 rounded-lg text-red-500 hover:bg-red-50" title="Visszavonás"><Trash2 size={15} /></button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={createKey} className="border-t border-gray-100 pt-4 space-y-3">
          <p className="text-sm font-medium text-gray-900">Új kulcs</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <input required placeholder="Név (pl. Gabi GPT)" value={form.name} maxLength={60}
              onChange={e => setForm({ ...form, name: e.target.value })}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm" />
            <select required value={form.ownerId} onChange={e => setForm({ ...form, ownerId: e.target.value })}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white">
              <option value="">Kinek a nevében dolgozik?</option>
              {humans.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.readOnly} onChange={e => setForm({ ...form, readOnly: e.target.checked })} /> Csak olvasás</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.allowQueryKey} onChange={e => setForm({ ...form, allowQueryKey: e.target.checked })} /> URL-kulcs engedélye (ChatGPT-connector)</label>
            <label className="flex items-center gap-2">Lejár
              <input type="number" min={1} max={3650} placeholder="nap" value={form.expiresInDays}
                onChange={e => setForm({ ...form, expiresInDays: e.target.value })}
                className="w-20 border border-gray-200 rounded-lg px-2 py-1 text-sm" /> nap múlva
            </label>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-gray-600">Szűkítés területenként (a tulajdonos jogain belül)</summary>
            <div className="mt-2"><PermGrid value={formPerms} onChange={(a, l) => setFormPerms({ ...formPerms, [a]: l })} /></div>
          </details>
          <button className="bg-gray-900 text-white rounded-lg px-4 py-2 text-sm font-medium">Kulcs létrehozása</button>
        </form>
      </section>

      <section className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div>
          <h2 className="font-semibold text-gray-900">Felhasználói jogok</h2>
          <p className="text-sm text-gray-500 mt-1">
            Mit láthat és írhat az adott ember — és ezzel együtt az ő ágensei. Az admin mindent elér.
          </p>
        </div>
        <div className="divide-y divide-gray-100">
          {users.map(u => (
            <div key={u.id} className="py-3">
              <button className="w-full flex items-center justify-between text-left" onClick={() => setOpenUser(openUser === u.id ? null : u.id)}>
                <span className="text-sm font-medium text-gray-900">{u.name} <span className="text-gray-400 font-normal">· {u.email}</span></span>
                <span className="text-xs text-gray-500">{u.role === 'admin' ? 'admin — mindent elér' : u.active ? 'jogok ▾' : 'inaktív'}</span>
              </button>
              {openUser === u.id && (
                <div className="mt-3"><PermGrid value={u.effective} disabled={u.role === 'admin'} onChange={(a, l) => saveUserPerm(u, a, l)} /></div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
