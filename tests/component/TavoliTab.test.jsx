// @vitest-environment happy-dom
'use strict'

// LA PAGINA «TAVOLI» (REQ-TAVOLI-003). Flavio, 04/12/2026: la sala dall'alto,
// su una pagina sua accanto agli ordini. Le scritture restano appese per
// sempre, come senza rete: ogni gesto si deve vedere lo stesso.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import '@testing-library/jest-dom/vitest'

const filo = vi.hoisted(() => ({ impostazioni: {}, ordini: [] }))
vi.mock('../../src/lib/api.js', () => ({
  settingsIniziali: () => filo.impostazioni,
  subscribeSettings: (cb) => { cb(filo.impostazioni); return () => {} },
  subscribeActiveOrders: (cb) => { cb(filo.ordini); return () => {} },
  updateSettings: vi.fn(() => new Promise(() => {})),
}))

import TavoliTab from '../../src/components/TavoliTab.jsx'
import { updateSettings } from '../../src/lib/api.js'
import { mostraOrdine, nascondiOrdine } from '../../src/lib/ordiniNascosti.js'
import { indirizzoConti, ricordaVistaConti } from '../../src/lib/vistaConti.js'

const Dove = () => { const l = useLocation(); return <p>SONO SU {l.pathname + l.search}</p> }
const apri = (props = { gestore: true }) =>
  render(
    <MemoryRouter initialEntries={['/bar?tab=tavoli']}>
      <Routes>
        <Route path="/bar" element={<TavoliTab {...props} />} />
        <Route path="*" element={<Dove />} />
      </Routes>
    </MemoryRouter>
  )

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  filo.impostazioni = {
    workflow_enabled: false,
    licenza: { stato: 'attiva', moduli: { menu_tavoli: true } },
    sala_tavoli: [{ id: 'a', nome: '4', x: 10, y: 10 }, { id: 'b', nome: 'Terrazza', x: 50, y: 50 }],
  }
  filo.ordini = [
    {
      id: 'o1', daily_number: 12, customer_name: 'Marco', table_label: '4', status: 'aperto', payment_status: 'non_richiesto',
      total: 16, payments: [], comande: [{ id: 'c1', status: 'ricevuto', items: [{ drink_id: 'n', name: 'Negroni', unit_price: 8, qty: 2 }] }],
    },
  ]
})

describe('la sala vista dall’alto', () => {
  it('i tab «Ordini» e «Tavoli», e ogni tavolo dice se è libero o occupato', () => {
    apri()
    expect(screen.getByRole('link', { name: 'Ordini' })).toHaveAttribute('href', '/bar')
    expect(screen.getByRole('link', { name: 'Tavoli' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: /^Tavolo 4, Occupato, 16,00/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tavolo Terrazza, Libero' })).toBeInTheDocument()
  })

  it('incassato coi drink ancora da fare, il tavolo resta occupato', () => {
    filo.impostazioni.workflow_enabled = true
    filo.ordini[0].payment_status = 'pagato'
    nascondiOrdine('o1')
    const { unmount } = apri()
    expect(screen.getByRole('button', { name: /^Tavolo 4, Occupato/ })).toBeInTheDocument()
    unmount()
    mostraOrdine('o1')
  })

  it('toccando un tavolo libero si apre un conto col tavolo già scritto', async () => {
    apri()
    await userEvent.click(screen.getByRole('button', { name: /Terrazza/ }))
    expect(screen.getByText('SONO SU /pos?tavolo=Terrazza')).toBeInTheDocument()
  })

  it('la sala, che non ha il POS, passa dal menù dello staff', async () => {
    apri({ gestore: false })
    expect(screen.queryByRole('button', { name: /Disponi/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Terrazza/ }))
    expect(screen.getByText('SONO SU /menu?tavolo=Terrazza')).toBeInTheDocument()
  })

  it('toccando un tavolo occupato si vedono i suoi conti e cosa c’è dentro', async () => {
    apri()
    await userEvent.click(screen.getByRole('button', { name: /^Tavolo 4/ }))
    expect(screen.getByText('2× Negroni')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /#12 · Marco/ }))
    expect(screen.getByText('SONO SU /ordine/o1')).toBeInTheDocument()
  })

  it('uscendo da un conto si torna ai tavoli, o alla coda se si veniva da lì', () => {
    apri()
    expect(indirizzoConti()).toBe('/bar?tab=tavoli')
    ricordaVistaConti('coda')
    expect(indirizzoConti()).toBe('/bar')
  })
})

describe('disporre i tavoli', () => {
  const editor = async () => {
    apri()
    await userEvent.click(screen.getByRole('button', { name: /Disponi i tavoli/ }))
  }
  const salvati = () => updateSettings.mock.calls.at(-1)[0].sala_tavoli

  it('si aggiunge un tavolo, e si vede subito', async () => {
    await editor()
    await userEvent.click(screen.getByRole('button', { name: /Tavolo$/ }))
    expect(salvati().map((t) => t.nome)).toEqual(['4', 'Terrazza', '1'])
    expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument()
  })

  it('si sposta con le frecce, senza il dito', async () => {
    await editor()
    fireEvent.keyDown(screen.getByRole('button', { name: '4' }), { key: 'ArrowRight' })
    expect(salvati()[0]).toMatchObject({ id: 'a', x: 12.5, y: 10 })
  })

  it('trascinandolo si salva una volta, quando lo si lascia', async () => {
    await editor()
    const pianta = document.querySelector('.sala-pianta')
    pianta.getBoundingClientRect = () => ({ width: 1000, height: 500, left: 0, top: 0 })
    const t = screen.getByRole('button', { name: '4' })
    fireEvent.pointerDown(t, { clientX: 100, clientY: 50, pointerId: 1 })
    fireEvent.pointerMove(t, { clientX: 200, clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(t, { clientX: 300, clientY: 150, pointerId: 1 })
    expect(updateSettings).not.toHaveBeenCalled()
    fireEvent.pointerUp(t, { pointerId: 1 })
    expect(updateSettings).toHaveBeenCalledTimes(1)
    expect(salvati()[0]).toMatchObject({ x: 30, y: 30 })
  })

  it('il nome doppio non passa, quello nuovo sì; «Togli» lo toglie', async () => {
    await editor()
    await userEvent.click(screen.getByRole('button', { name: '4' }))
    const nome = screen.getByLabelText('Nome del tavolo')
    await userEvent.clear(nome)
    await userEvent.type(nome, 'terrazza{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('nessun altro tavolo')
    expect(updateSettings).not.toHaveBeenCalled()
    await userEvent.clear(nome)
    await userEvent.type(nome, 'Bancone{Enter}')
    expect(salvati()[0].nome).toBe('Bancone')
    await userEvent.click(screen.getByRole('button', { name: /Togli/ }))
    expect(salvati().map((t) => t.nome)).toEqual(['Terrazza'])
  })
})
