// La temporada (y el "día" de un partido) se cuenta con el reloj de
// Argentina, no con el del servidor (UTC, 3 horas adelantado): si no, un
// partido jugado el 31 de diciembre a las 22 caería en la temporada
// siguiente, y una noche de truco quedaría partida en dos días a las 21.
// Desfasaje fijo porque Argentina no tiene horario de verano.
const ARGENTINA_OFFSET_HOURS = 3

// Fecha corrida para que sus getUTC*/toISOString den la hora de Argentina.
export function toArgentina(date: Date | string): Date {
  return new Date(new Date(date).getTime() - ARGENTINA_OFFSET_HOURS * 3600 * 1000)
}

export function seasonYearOf(date: Date | string): number {
  return toArgentina(date).getUTCFullYear()
}

// Primer instante de la temporada: el 1° de enero a las 0 de Argentina.
export function seasonStart(year: number): Date {
  return new Date(Date.UTC(year, 0, 1, ARGENTINA_OFFSET_HOURS))
}
