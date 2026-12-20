export const MATCH_MESSAGE_MAX_LENGTH = 300
// Mismo tope que usa el id de live_matches (ver la validación del PUT en
// api/matches.ts): no todo id de partido es un uuid (makeId tiene un
// fallback sin crypto.randomUUID), así que esto nunca valida contra UUID_RE.
export const MATCH_ID_MAX_LENGTH = 100

export function isValidMatchId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= MATCH_ID_MAX_LENGTH
}

export function isValidMatchMessageContent(content: unknown): content is string {
  return typeof content === 'string' && content.trim().length > 0 && content.length <= MATCH_MESSAGE_MAX_LENGTH
}
