/** Kliens-biztos (csak tiszta függvények) — a naplóbeli szereplő-címkék kezelése. */

/** Az ágens-szereplőket felismerő jelölés a címkében (a delegált jóváhagyás szabálya erre épül). */
export const AGENT_MARK = '(ágens,'

export function agentLabel(keyName: string, ownerName: string): string {
  return `${keyName} ${AGENT_MARK} ${ownerName} nevében)`
}

export function isAgentActor(actor: string | null | undefined): boolean {
  if (!actor) return false
  return actor === 'Arthur' || actor === 'agent' || actor === 'mcp' || actor.includes(AGENT_MARK)
}
