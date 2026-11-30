// "y" se vuelve "e" antes de una palabra que empieza con el sonido "i"
// (Inés, Hilda), salvo que esa palabra arranque con el diptongo "hie"/"hia"
// (ahí sí queda "y": "oro y hierro"). Nombres de pila rara vez caen en esa
// excepción, así que no hace falta contemplarla acá.
function conjuncion(siguiente: string): 'y' | 'e' {
  const palabra = siguiente.trim().toLowerCase()
  if (palabra.startsWith('hie') || palabra.startsWith('hia')) return 'y'
  if (palabra.startsWith('i') || palabra.startsWith('hi')) return 'e'
  return 'y'
}

// "Ana, Bruno y Cami" en vez de "Ana, Bruno, Cami" (y "Ana e Inés" en vez de
// "Ana y Inés"): así se nombra un equipo en toda la app (Historial, imagen
// para compartir, resumen de temporada, etc.).
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  const ultimo = names[names.length - 1]
  return `${names.slice(0, -1).join(', ')} ${conjuncion(ultimo)} ${ultimo}`
}
