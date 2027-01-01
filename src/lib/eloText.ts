// 1184 → "1.184", para los números grandes del ADN.
export const eloText = (elo: number) => String(elo).replace(/\B(?=(\d{3})+$)/g, '.')
