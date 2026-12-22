import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TeamPicker } from './TeamPicker'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup({
  registered,
  initialSelectedIds = [],
  excludeIds = [],
}: {
  registered: { id?: string; name: string }
  initialSelectedIds?: string[]
  excludeIds?: string[]
}) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(new Response(JSON.stringify(url.includes('/register') ? registered : []), { status: 200 })),
  )
  vi.stubGlobal('fetch', fetchMock)
  render(
    <TeamPicker
      title="Nosotros"
      teamSize={2}
      initialSelectedIds={initialSelectedIds}
      excludeIds={excludeIds}
      knownNames={{ ana: 'Ana', beto: 'Beto' }}
      currentUserId="yo"
      onConfirm={vi.fn()}
      onBack={vi.fn()}
    />,
  )
  return fetchMock
}

function register(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Registrar jugador nuevo' }))
  fireEvent.change(screen.getByPlaceholderText('Nombre del jugador'), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
}

describe('TeamPicker — registrar jugador nuevo', () => {
  it('registra el nombre del diálogo y lo deja elegido', async () => {
    const fetchMock = setup({ registered: { id: 'caro', name: 'Caro' } })
    register('Caro')
    expect(await screen.findByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('Caro')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/register',
      expect.objectContaining({ body: JSON.stringify({ name: 'Caro', confirm: true, requesterId: 'yo' }) }),
    )
  })

  it('escribir el nombre de alguien ya elegido no lo saca del equipo', async () => {
    setup({ registered: { id: 'ana', name: 'Ana' }, initialSelectedIds: ['ana'] })
    register('ana')
    expect(await screen.findByText('Ana ya está en este equipo.')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
  })

  it('no deja sumar a alguien que ya está en otro equipo', async () => {
    setup({ registered: { id: 'beto', name: 'Beto' }, excludeIds: ['beto'] })
    register('Beto')
    expect(await screen.findByText('Beto ya está en otro equipo.')).toBeInTheDocument()
    expect(screen.getByText('0/2')).toBeInTheDocument()
  })

  it('una respuesta sin id se trata como error, sin ocupar un lugar', async () => {
    setup({ registered: { name: 'Caro' } })
    register('Caro')
    await waitFor(() => expect(screen.getByText('No se pudo registrar. Intentá de nuevo.')).toBeInTheDocument())
    expect(screen.getByText('0/2')).toBeInTheDocument()
  })
})
