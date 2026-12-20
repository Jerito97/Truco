// Mismo alfabeto que usa la migración/backfill de grupos en ensureSchema.ts
// (sin 0/O, 1/I/L, para que no haya que distinguirlos al transcribir el
// código a mano) y la misma duración (7 días, el admin puede regenerarlo
// cuando quiera desde antes de que venza).
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const INVITE_CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/
export const INVITE_CODE_TTL_DAYS = 7

export function generateInviteCode(): string {
  let code = ''
  for (let i = 0; i < 8; i++) {
    code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return code
}

export function inviteCodeExpiry(): Date {
  return new Date(Date.now() + INVITE_CODE_TTL_DAYS * 24 * 60 * 60 * 1000)
}
