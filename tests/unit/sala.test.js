'use strict'

// LA SALA IN PIANTA (REQ-TAVOLI-003): il tavolo è il conto col suo nome nel
// campo «Tavolo», libero o occupato. Flavio, 04/12/2026.

import { describe, it, expect } from 'vitest'
import { aggiungiTavolo, chiaveTavolo, rinominaTavolo, salaConConti, spostaTavolo, tavoliDi, togliTavolo } from '../../src/lib/sala.js'

const conto = (id, table_label, extra = {}) => ({
  id,
  table_label,
  status: 'aperto',
  payment_status: 'non_richiesto',
  total: 16,
  payments: [],
  comande: [{ id: 'c1', status: 'in_preparazione', items: [{ drink_id: 'n', name: 'Negroni', unit_price: 8, qty: 2 }] }],
  ...extra,
})
const TAVOLI = [{ id: 'a', nome: '4', x: 10, y: 10 }, { id: 'b', nome: 'Terrazza', x: 50, y: 50 }]

describe('chi sta a ogni tavolo', () => {
  it('«4», « 4 » e «Tavolo 4» sono lo stesso tavolo', () => {
    expect(['4', ' 4 ', 'Tavolo 4', 'TAVOLO  4'].map(chiaveTavolo)).toEqual(['4', '4', '4', '4'])
    expect(chiaveTavolo('Tavolo')).toBe('tavolo')
  })
  it('occupato con un conto aperto, coi soldi e il lavoro dei suoi conti', () => {
    const s = salaConConti(TAVOLI, [conto('1', '4'), conto('2', 'tavolo 4', { comande: [{ id: 'x', status: 'pronto', items: [{ name: 'Gin', qty: 1 }] }] })])
    expect(s.tavoli[0]).toMatchObject({ occupato: true, dovuto: 32, daFare: 1, pronte: 1 })
    expect(s.tavoli[0].conti.map((o) => o.id)).toEqual(['1', '2'])
    expect(s.tavoli[1]).toMatchObject({ occupato: false, dovuto: 0 })
  })
  it('pagato si libera; seguendo il servizio, solo quando è tutto servito', () => {
    const pagato = conto('1', '4', { payment_status: 'pagato' })
    expect(salaConConti(TAVOLI, [pagato]).tavoli[0].occupato).toBe(false)
    expect(salaConConti(TAVOLI, [pagato], { workflowOn: true }).tavoli[0].occupato).toBe(true)
  })
  it('annullato si libera', () => {
    expect(salaConConti(TAVOLI, [conto('1', '4', { status: 'annullato' })]).tavoli[0].occupato).toBe(false)
  })
  it('un tavolo scritto a mano che non è in pianta si vede lo stesso; un conto senza tavolo no', () => {
    const s = salaConConti(TAVOLI, [conto('1', '7 bis'), conto('2', null)])
    expect(s.fuoriPianta.map((t) => t.nome)).toEqual(['7 bis'])
    const lungo = 'Tavolata compleanno Marco'
    expect(salaConConti([], [conto('1', lungo)]).fuoriPianta[0].nome).toBe(lungo)
  })
})

describe('la pianta', () => {
  it('dalle impostazioni passano solo i tavoli leggibili, dentro la sala', () => {
    expect(tavoliDi({ sala_tavoli: [{ id: 'a', nome: ' 1 ', x: 400, y: -3 }, { id: 'b', nome: ' ' }, null] })).toEqual([{ id: 'a', nome: '1', x: 92.5, y: 7.5 }])
    expect(tavoliDi({})).toEqual([])
  })
  it('i tavoli aggiunti prendono il primo numero e il primo posto liberi', () => {
    let t = []
    for (let i = 0; i < 10; i++) t = aggiungiTavolo(t, `t${i}`)
    expect(t.map((x) => x.nome)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
    expect(new Set(t.map((x) => `${x.x}-${x.y}`)).size).toBe(10)
    expect(aggiungiTavolo(togliTavolo(t, 't2'), 'n').at(-1).nome).toBe('3')
  })
  it('spostando ci si aggancia alla griglia', () => {
    expect(spostaTavolo(TAVOLI, 'a', 31.1, 48.9)[0]).toMatchObject({ x: 30, y: 50 })
  })
  it('due tavoli non hanno lo stesso nome', () => {
    expect(rinominaTavolo(TAVOLI, 'a', 'tavolo terrazza')).toBeNull()
    expect(rinominaTavolo(TAVOLI, 'a', '  ')).toBeNull()
    expect(rinominaTavolo(TAVOLI, 'a', ' Bancone ')[0].nome).toBe('Bancone')
  })
})
