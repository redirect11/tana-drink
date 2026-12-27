// @vitest-environment happy-dom
'use strict'

// L'AVVISO E L'ELENCO DELLE SCADENZE (REQ-MAG-057). Il conto ha la sua prova
// (lotti.test.js); qui si guarda che compaia solo quando serve e che porti
// alla scheda.

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import ScadenzeMagazzino from '../../src/components/ScadenzeMagazzino.jsx'

const prodotto = (id, scadenza) => ({
  id,
  name: id,
  stock: 2,
  lotti: { l: { codice: `L-${id}`, qty: 2, caricato_il: '2026-12-01', scadenza } },
})

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-10T18:00:00Z') }))
afterEach(() => vi.useRealTimers())

describe('le scadenze in cima ai prodotti', () => {
  it('senza niente in scadenza non c’è', () => {
    const { container } = render(<ScadenzeMagazzino items={[prodotto('Latte', '2027-02-01')]} onApri={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('dice quanti, e aperto porta alla scheda del prodotto', () => {
    const onApri = vi.fn()
    const panna = prodotto('Panna', '2026-12-09')
    render(<ScadenzeMagazzino items={[prodotto('Latte', '2026-12-12'), panna]} onApri={onApri} />)
    const testata = screen.getByRole('button', { name: /Scadenze/ })
    expect(testata).toHaveTextContent('scaduti: 1 · entro 7 giorni: 1')
    fireEvent.click(testata)
    expect(screen.getByRole('button', { name: /Latte · lotto L-Latte · 2 pz.*entro il 12\/12\/26/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Panna.*scaduto il 09\/12\/26/ }))
    expect(onApri).toHaveBeenCalledWith(panna)
  })
})
