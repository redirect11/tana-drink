// ── LA SALA IN PIANTA (REQ-TAVOLI-003) ───────────────────────────────
//
// «Posizionamento grafico tavoli … in modalità vista dall'alto/occhio di
// falco su pagina indipendente chiamata TAVOLI» (Flavio, 04/12/2026).
//
// I TAVOLI SONO GLI ORDINI (Daniele, 16/11/2026: «fa esattamente quello che fa
// adesso. Al massimo si gestisce lo stato di libero/occupato»). La pianta non
// aggiunge niente al conto: un tavolo è occupato se c'è un conto aperto col
// suo nome nel campo «Tavolo», che è quello di sempre e resta testo libero.
//
// La pianta sta nelle impostazioni del locale, `sala_tavoli`: un elenco di
// { id, nome, x, y }, con x e y in centesimi della sala (0-100), così vale su
// ogni schermo. L'anagrafica col QR (REQ-TAVOLI-001) è un'altra cosa.
//
// Logica pura: niente Firebase.

import { contoChiuso } from './comande.js'
import { orderDue, round2 } from './pagamento.js'
import { ORDER_STATUSES } from './orderStatus.js'

// La griglia a cui si aggancia un tavolo trascinato: a mano libera due tavoli
// in fila non risultano mai in fila.
export const PASSO_GRIGLIA = 2.5
export const NOME_TAVOLO_MAX = 20

// x e y dicono il CENTRO del tavolo: ai bordi se ne lascia fuori la metà che
// ingombra, se no un tavolo contro il muro si vede a metà.
const MINIMO = 7.5
const MASSIMO = 92.5

const aggancia = (n) =>
  Math.min(MASSIMO, Math.max(MINIMO, Math.round((Number(n) || 0) / PASSO_GRIGLIA) * PASSO_GRIGLIA))

// Come si riconosce un tavolo: «4», « 4 » e «Tavolo 4» sono lo stesso. Il
// campo del conto lo scrive chi ha in mano un vassoio.
export const chiaveTavolo = (nome) =>
  String(nome ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^tavolo (?=.)/, '')

export const nomePulito = (nome) => String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, NOME_TAVOLO_MAX).trim()

export function tavoliDi(impostazioni) {
  const elenco = impostazioni?.sala_tavoli
  if (!Array.isArray(elenco)) return []
  return elenco
    .filter((t) => t?.id && nomePulito(t.nome))
    .map((t) => ({ id: t.id, nome: nomePulito(t.nome), x: aggancia(t.x), y: aggancia(t.y) }))
}

// CHI STA A OGNI TAVOLO. Torna i tavoli coi loro conti aperti e, a parte, i
// tavoli scritti su un conto che in pianta non ci sono: senza, un «7 bis»
// battuto a mano sparirebbe da questa pagina. I conti senza tavolo (asporto,
// banco) restano nella schermata degli ordini.
export function salaConConti(tavoli, ordini, { workflowOn = false } = {}) {
  const perTavolo = new Map()
  const nomi = new Map()
  for (const o of ordini || []) {
    const k = chiaveTavolo(o.table_label)
    if (!k || contoChiuso(o, { workflowOn })) continue
    if (!perTavolo.has(k)) perTavolo.set(k, [])
    perTavolo.get(k).push(o)
    // Il nome per intero: il conto nuovo a questo tavolo deve portare lo stesso.
    if (!nomi.has(k)) nomi.set(k, String(o.table_label).trim())
  }
  const inPianta = new Set((tavoli || []).map((t) => chiaveTavolo(t.nome)))
  return {
    tavoli: (tavoli || []).map((t) => situazione(t, perTavolo.get(chiaveTavolo(t.nome)) || [])),
    fuoriPianta: [...perTavolo]
      .filter(([k]) => !inPianta.has(k))
      .map(([k, conti]) => situazione({ id: `fuori-${k}`, nome: nomi.get(k) }, conti)),
  }
}

// Quello che serve a chi lavora: quanto c'è da incassare e a che punto è la
// roba. «Pronte» conta le comande ferme sul banco da portare.
function situazione(tavolo, conti) {
  const comande = conti.flatMap((o) => (o.comande || []).filter((c) => (c.items || []).length > 0))
  const quante = (...stati) => comande.filter((c) => stati.includes(c.status)).length
  return {
    ...tavolo,
    conti,
    occupato: conti.length > 0,
    dovuto: round2(conti.reduce((s, o) => s + orderDue(o), 0)),
    pronte: quante(ORDER_STATUSES.PRONTO),
    daFare: quante(ORDER_STATUSES.RICEVUTO, ORDER_STATUSES.IN_PREPARAZIONE),
  }
}

// ── L'EDITOR ─────────────────────────────────────────────────────────
// Ogni gesto torna l'elenco NUOVO da salvare.

// Il tavolo nuovo prende il primo numero libero e il primo posto libero, da
// sinistra a destra: aggiungendone dieci di fila non finiscono uno sull'altro.
export function aggiungiTavolo(tavoli, id) {
  const presi = new Set(tavoli.map((t) => chiaveTavolo(t.nome)))
  let n = 1
  while (presi.has(String(n))) n += 1
  const occupato = (x, y) => tavoli.some((t) => Math.abs(t.x - x) < 12 && Math.abs(t.y - y) < 12)
  for (let y = 10; y <= 90; y += 20)
    for (let x = 10; x <= 90; x += 20) if (!occupato(x, y)) return [...tavoli, { id, nome: String(n), x, y }]
  return [...tavoli, { id, nome: String(n), x: 50, y: 50 }]
}

export const spostaTavolo = (tavoli, id, x, y) =>
  tavoli.map((t) => (t.id === id ? { ...t, x: aggancia(x), y: aggancia(y) } : t))

export const togliTavolo = (tavoli, id) => tavoli.filter((t) => t.id !== id)

// Due tavoli con lo stesso nome mostrerebbero lo stesso conto: torna null, e
// chi chiama lo dice.
export function rinominaTavolo(tavoli, id, nome) {
  const pulito = nomePulito(nome)
  if (!pulito || tavoli.some((t) => t.id !== id && chiaveTavolo(t.nome) === chiaveTavolo(pulito))) return null
  return tavoli.map((t) => (t.id === id ? { ...t, nome: pulito } : t))
}
