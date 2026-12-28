'use strict'

// I LOTTI (REQ-MAG-059) E LE SCADENZE (REQ-MAG-057). Flavio, 04/12/2026: «nei
// movimenti del prodotto devono essere registrati i lotti, ovviamente in
// consumo si metterà il lotto più vecchio». Il residuo non è scritto: si
// ricava dalla giacenza, e queste prove dicono che i conti tornano lo stesso.

import { describe, it, expect } from 'vitest'
import {
  LOTTI_FINITI_TENUTI,
  consumareEntro,
  lottiConResiduo,
  lottiDaTogliere,
  lottiInGiacenza,
  lottiMossi,
  nuovoIdLotto,
  patchLotti,
  righeLotti,
  scadenzeDiMagazzino,
  statoScadenza,
} from '../../src/lib/lotti.js'

const lotto = (codice, qty, caricato_il, extra = {}) => ({ codice, qty, caricato_il, scadenza: null, aperto_il: null, ...extra })
const latte = (stock, extra = {}) => ({
  id: 'latte',
  name: 'Latte',
  stock,
  lotti: { b: lotto('B', 6, '2026-12-10T10:00:00Z'), a: lotto('A', 4, '2026-12-01T10:00:00Z') },
  ...extra,
})
const residui = (item) => lottiConResiduo(item).map((l) => [l.codice, l.residuo])

describe('esce sempre il lotto più vecchio', () => {
  it('a magazzino pieno ci sono tutti e due, dal più vecchio', () => {
    expect(residui(latte(10))).toEqual([['A', 4], ['B', 6]])
  })
  it('usciti cinque pezzi, il primo è finito e il secondo cominciato', () => {
    expect(residui(latte(5))).toEqual([['A', 0], ['B', 5]])
    expect(lottiInGiacenza(latte(5)).map((l) => l.codice)).toEqual(['B'])
  })
  it('sotto zero non c’è più niente di nessun lotto', () => {
    expect(residui(latte(-2))).toEqual([['A', 0], ['B', 0]])
  })
  it('la merce di prima dei lotti è «senza lotto», ed esce per prima', () => {
    expect(residui(latte(13))).toEqual([[null, 3], ['A', 4], ['B', 6]])
  })
})

describe('che lotti tocca un movimento', () => {
  it('una vendita a cavallo di due lotti li dice tutti e due', () => {
    expect(lottiMossi(latte(7), -3)).toEqual([{ id: 'a', codice: 'A', qty: 1 }, { id: 'b', codice: 'B', qty: 2 }])
  })
  it('lo storno torna nei lotti da cui era uscito', () => {
    expect(lottiMossi(latte(4), 3)).toEqual([{ id: 'a', codice: 'A', qty: 1 }, { id: 'b', codice: 'B', qty: 2 }])
  })
  it('4 cl da una bottiglia da 70 restano una frazione leggibile', () => {
    expect(lottiMossi(latte(10), -4 / 70)).toEqual([{ id: 'a', codice: 'A', qty: 0.057143 }])
  })
  it('un prodotto senza lotti non ha niente da dire', () => {
    expect(lottiMossi({ stock: 5 }, -1)).toEqual([])
    expect(lottiMossi({ stock: 5, lotti: {} }, -1)).toEqual([])
  })
})

it('dei lotti finiti si tengono gli ultimi, i più vecchi si tolgono', () => {
  const lotti = Object.fromEntries(
    Array.from({ length: LOTTI_FINITI_TENUTI + 3 }, (_, i) => [`l${String(i).padStart(2, '0')}`, lotto(`L${i}`, 1, `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`)])
  )
  expect(lottiDaTogliere({ stock: 1, lotti })).toEqual(['l00', 'l01'])
  expect(lottiDaTogliere(latte(0))).toEqual([])
})

it('l’id di un lotto non ha punti: diventa un pezzo di percorso', () => {
  expect(nuovoIdLotto()).not.toMatch(/\./)
  expect(nuovoIdLotto()).not.toBe(nuovoIdLotto())
})

describe('da consumare entro', () => {
  const prodotto = { decadimento_giorni: 3 }
  it('vale la prima fra scadenza e giorni dall’apertura', () => {
    expect(consumareEntro({ scadenza: '2026-12-31', aperto_il: '2026-12-10' }, prodotto)).toBe('2026-12-13')
    expect(consumareEntro({ scadenza: '2026-12-11', aperto_il: '2026-12-10' }, prodotto)).toBe('2026-12-11')
  })
  it('senza decadimento l’apertura non dice niente; senza date nemmeno', () => {
    expect(consumareEntro({ aperto_il: '2026-12-10' }, {})).toBeNull()
    expect(consumareEntro({}, prodotto)).toBeNull()
  })
  it('scaduto, in scadenza da sette giorni prima, o niente', () => {
    expect(statoScadenza('2026-12-09', '2026-12-10')).toBe('scaduto')
    expect(statoScadenza('2026-12-10', '2026-12-10')).toBe('in_scadenza')
    expect(statoScadenza('2026-12-17', '2026-12-10')).toBe('in_scadenza')
    expect(statoScadenza('2026-12-18', '2026-12-10')).toBeNull()
  })
  it('l’elenco guarda solo quello che c’è ancora, dalla data più vicina', () => {
    const conDate = latte(5, {
      lotti: {
        a: lotto('A', 4, '2026-12-01', { scadenza: '2026-12-02' }), // finito
        b: lotto('B', 6, '2026-12-10', { scadenza: '2026-12-15' }),
      },
    })
    const panna = { id: 'panna', name: 'Panna', stock: 1, lotti: { p: lotto('P', 1, '2026-12-01', { scadenza: '2026-12-05' }) } }
    expect(scadenzeDiMagazzino([conDate, panna, { id: 'x', stock: 3 }], '2026-12-10').map((r) => [r.item.name, r.stato])).toEqual([
      ['Panna', 'scaduto'],
      ['Latte', 'in_scadenza'],
    ])
  })
})

describe('le caselle della scheda', () => {
  it('scrivono solo quello che è cambiato, col suo percorso', () => {
    const item = latte(10)
    const righe = righeLotti(item).map((r) => (r.id === 'a' ? { ...r, aperto_il: '2026-12-12' } : r))
    expect(patchLotti(item, righe)).toEqual({ 'lotti.a.aperto_il': '2026-12-12' })
    expect(patchLotti(item, righeLotti(item))).toEqual({})
  })
  it('la giacenza senza lotto ne diventa uno, e resta la più vecchia', () => {
    const item = latte(12)
    const righe = righeLotti(item).map((r) => (r.id ? r : { ...r, codice: ' Z9 ' }))
    const patch = patchLotti(item, righe, () => 'nuovo')
    expect(patch).toEqual({
      'lotti.nuovo': { codice: 'Z9', scadenza: null, aperto_il: null, qty: 2, caricato_il: null },
    })
    const dopo = { ...item, lotti: { ...item.lotti, nuovo: patch['lotti.nuovo'] } }
    expect(residui(dopo)).toEqual([['Z9', 2], ['A', 4], ['B', 6]])
  })
})
