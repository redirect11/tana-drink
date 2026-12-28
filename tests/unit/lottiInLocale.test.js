// @vitest-environment happy-dom
'use strict'

// I LOTTI NEI MOVIMENTI, SENZA RETE (REQ-MAG-059). Come giroInLocale.test.js:
// ogni scrittura resta appesa per sempre e ogni lettura risponde con quello
// che c'era prima. Si mocka solo Firestore: quello che si prova è api.js.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { lottiInGiacenza } from '../../src/lib/lotti.js'
import { ORDER_STATUSES } from '../../src/lib/orderStatus.js'

const mai = () => new Promise(() => {})
const stato = { ordine: null, articoli: {}, drink: {}, scritture: [] }

vi.mock('../../src/lib/firebaseClient.js', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', email: 'banco@tana.it', displayName: 'Banco' } },
  functions: {},
  storage: {},
}))

const leggi = async (ref) => {
  if (ref?.col === 'inventory_items') {
    const a = stato.articoli[ref.id]
    return { exists: () => !!a, id: ref.id, data: () => a }
  }
  if (ref?.col === 'orders') {
    return { exists: () => !!stato.ordine, id: ref.id, data: () => stato.ordine }
  }
  // La ricetta sta sul drink: quando una comanda si corregge, le righe
  // riscritte sul conto non se la portano dietro ed è di qui che si rilegge.
  if (ref?.col === 'drinks') {
    const d = stato.drink[ref.id]
    return { exists: () => !!d, id: ref.id, data: () => d }
  }
  return { exists: () => false, data: () => ({}) }
}

vi.mock('firebase/firestore', () => ({
  collection: (_db, nome) => ({ col: nome }),
  doc: (_db, col, id) => ({ col: col || 'orders', id: id || 'ord-1' }),
  getDoc: vi.fn(leggi),
  getDocFromCache: vi.fn(leggi),
  getDocs: vi.fn(async () => ({ docs: [] })),
  getDocsFromCache: vi.fn(async () => ({ docs: [] })),
  addDoc: vi.fn((c, data) => {
    stato.scritture.push({ tipo: 'add', col: c?.col, data })
    return mai()
  }),
  setDoc: vi.fn((ref, data) => {
    stato.scritture.push({ tipo: 'set', col: ref?.col, id: ref?.id, data })
    return mai()
  }),
  updateDoc: vi.fn((ref, patch) => {
    stato.scritture.push({ tipo: 'update', col: ref?.col, id: ref?.id, patch })
    return mai()
  }),
  deleteDoc: vi.fn(() => mai()),
  query: () => ({}),
  where: () => ({}),
  documentId: () => 'id',
  orderBy: () => ({}),
  limit: () => ({}),
  onSnapshot: () => () => {},
  serverTimestamp: () => null,
  // Si tiene il segno chiesto, non il risultato: è quello che si vuole
  // guardare — quanto lo scarico ha CHIESTO di togliere.
  increment: (n) => ({ inc: n }),
  deleteField: () => 'TOLTO',
  writeBatch: () => ({ update: vi.fn(), set: vi.fn(), commit: () => mai() }),
  Timestamp: class Timestamp {
    static fromDate(d) {
      return d
    }
    static fromMillis(m) {
      return m
    }
  },
}))

const api = await import('../../src/lib/api.js')
const { _azzeraMutazioni } = await import('../../src/lib/mutazioniOrdine.js')

// Si aspetta IL DATO — la scrittura sul magazzino — non un tempo a caso:
// lo scarico parte in sottofondo, e un `await` fisso sarebbe un test che
// passa sul portatile veloce e balla in CI.
async function scritturaSu(articolo, entro = 2000) {
  const fine = Date.now() + entro
  while (Date.now() < fine) {
    const w = stato.scritture.find(
      (s) => s.tipo === 'update' && s.col === 'inventory_items' && s.id === articolo
    )
    if (w) return w
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error(`nessuno ha scritto su ${articolo}`)
}

const gin = (stock, lotti) => ({
  id: 'gin',
  name: 'Gin Bombay',
  unit: 'pz',
  stock,
  package_size: 1000,
  content_unit: 'ml',
  low_threshold: 0,
  lotti,
})
const VECCHIO = { codice: 'A1', qty: 1, caricato_il: '2026-12-01T10:00:00.000Z', scadenza: null, aperto_il: null }
const NUOVO = { ...VECCHIO, codice: 'B2', qty: 3, caricato_il: '2026-12-10T10:00:00.000Z' }
const movimenti = () => stato.scritture.filter((s) => s.tipo === 'add' && s.col === 'stock_movements').map((s) => s.data)

const contoCol = (qty) => ({
  status: 'aperto',
  payment_status: 'non_richiesto',
  daily_number: 7,
  total: 8 * qty,
  discount_amount: 0,
  payments: [],
  items: [],
  comande: [
    {
      id: 'c1',
      seq: 1,
      status: ORDER_STATUSES.IN_PREPARAZIONE,
      inventory_applied: false,
      items: [
        {
          drink_id: 'negroni',
          name: 'Negroni',
          qty,
          unit_price: 8,
          recipe_items: [{ inventory_item_id: 'gin', qty: 250, unit: 'ml' }],
        },
      ],
    },
  ],
  created_at: '2026-09-04T20:00:00.000Z',
})

beforeEach(() => {
  _azzeraMutazioni?.()
  stato.ordine = null
  stato.articoli = {}
  stato.drink = { negroni: { recipe_items: [{ inventory_item_id: 'gin', qty: 250, unit: 'ml' }] } }
  stato.scritture = []
  vi.clearAllMocks()
})

describe('i lotti nei movimenti di magazzino', () => {
  it('la vendita segna il più vecchio, e quando finisce anche il successivo', async () => {
    // Un quarto di bottiglia nel lotto vecchio, tre nel nuovo: due Negroni
    // ne chiedono mezza.
    stato.articoli.gin = gin(3.25, { a: VECCHIO, b: NUOVO })
    stato.ordine = contoCol(2)
    await api.advanceComanda('ord-1', 'c1', ORDER_STATUSES.PRONTO)
    const w = await scritturaSu('gin')
    // La vendita scrive solo la giacenza: il residuo dei lotti si ricava.
    expect(w.patch).toEqual({ stock: { inc: -0.5 } })
    expect(movimenti()[0].lotti).toEqual([
      { id: 'a', codice: 'A1', qty: 0.25 },
      { id: 'b', codice: 'B2', qty: 0.25 },
    ])
  })

  it('un prodotto senza lotti si scala come prima', async () => {
    stato.articoli.gin = gin(4)
    stato.ordine = contoCol(1)
    await api.advanceComanda('ord-1', 'c1', ORDER_STATUSES.PRONTO)
    await scritturaSu('gin')
    expect(movimenti()[0]).not.toHaveProperty('lotti')
  })

  it('il carico crea il lotto con codice e scadenza, e torna subito', () => {
    const dopo = api.loadStock(gin(1, { a: VECCHIO }), 6, { lotto: { codice: ' L77 ', scadenza: '2027-01-31' } })
    expect(dopo.stock).toBe(7)
    const id = Object.keys(dopo.lotti).find((k) => k !== 'a')
    expect(dopo.lotti[id]).toMatchObject({ codice: 'L77', scadenza: '2027-01-31', qty: 6 })
    expect(dopo.lotti.a).toEqual(VECCHIO)
  })

  it('sul prodotto scrive solo la sua chiave: un carico da un altro terminale resta', async () => {
    api.loadStock(gin(1, { a: VECCHIO }), 6)
    const w = await scritturaSu('gin')
    const chiavi = Object.keys(w.patch)
    expect(chiavi).toHaveLength(2)
    expect(chiavi[1]).toMatch(/^lotti\.lt-/)
    expect(movimenti()[0].lotti).toEqual([{ id: chiavi[1].slice(6), codice: null, qty: 6 }])
  })

  // Non è un consumo: si rende l'ultimo arrivato, o quello che si sceglie, e
  // il vecchio — con la sua scadenza — resta sullo scaffale.
  it('il reso al fornitore toglie dal lotto reso, non dal più vecchio', async () => {
    const dopo = api.resoAlFornitore(gin(4, { a: VECCHIO, b: NUOVO }), 3)
    const w = await scritturaSu('gin')
    expect(w.patch).toEqual({ stock: { inc: -3 }, 'lotti.b.qty': { inc: -3 } })
    expect(movimenti()[0].lotti).toEqual([{ id: 'b', codice: 'B2', qty: 3 }])
    expect(lottiInGiacenza(dopo).map((l) => [l.codice, l.residuo])).toEqual([['A1', 1]])
  })
  it('si può rendere un lotto preciso, ma non più di quello che ha', () => {
    const item = gin(4, { a: VECCHIO, b: NUOVO })
    expect(lottiInGiacenza(api.resoAlFornitore(item, 1, { lottoId: 'a' })).map((l) => l.codice)).toEqual(['B2'])
    expect(() => api.resoAlFornitore(item, 2, { lottoId: 'a' })).toThrow(/lotto scelto/)
  })
})
