// ── I LOTTI DI UN PRODOTTO (REQ-MAG-059, REQ-MAG-057) ────────────────
//
// Flavio, 04/12/2026: «in ogni prodotto le caselle LOTTO - SCADENZA -
// APERTURA - DECADIMENTO e nei movimenti del prodotto devono essere
// registrati i lotti, ovviamente in consumo si metterà il lotto più vecchio».
//
// IL RESIDUO DI UN LOTTO NON È SCRITTO DA NESSUNA PARTE: SI RICAVA. Il lotto
// ricorda quanto è entrato; se esce sempre il più vecchio, quello che resta
// in giacenza sono per forza gli ultimi arrivati. Tenere un contatore per
// lotto avrebbe voluto dire una seconda verità accanto alla giacenza: due
// tablet senza rete scalano lo stesso lotto, un inventario corregge il
// totale, e da lì i lotti non tornano più. Così invece basta la giacenza,
// che si muove con `increment` e si riallinea da sola.
//
// La giacenza che nessun lotto spiega — la merce entrata prima di questa
// funzione, o in più a un inventario — è «senza lotto», e si considera la
// più vecchia.
//
// Sul prodotto: `lotti` è una mappa id → { codice, scadenza, aperto_il, qty,
// caricato_il }, con qty nell'unità della giacenza. Una mappa e non un
// elenco: due terminali che caricano insieme scrivono due chiavi diverse,
// un elenco lo riscriverebbe intero l'ultimo che arriva.
//
// Logica pura: niente Firebase.

import { shiftDay } from './ore.js'
import { formatoAttivo } from './lingua.js'

const r6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6
const testo = (v) => String(v ?? '').trim() || null

// Quanti lotti finiti si tengono: servono a riconoscere uno storno, e senza
// un tetto la birra, che arriva ogni settimana, ne accumula all'infinito.
export const LOTTI_FINITI_TENUTI = 20
// Da quanti giorni prima il gestionale avvisa.
export const GIORNI_AVVISO_SCADENZA = 7

let seq = 0
// L'id non deve contenere punti: diventa un pezzo di percorso Firestore.
export function nuovoIdLotto(rand = Math.random) {
  seq += 1
  return `lt-${Date.now().toString(36)}-${seq}-${Math.floor(rand() * 1e6)}`
}

export function nuovoLotto({ qty, codice = null, scadenza = null, aperto_il = null, caricato_il = null }) {
  return {
    codice: testo(codice),
    scadenza: testo(scadenza),
    aperto_il: testo(aperto_il),
    qty: r6(qty),
    caricato_il,
  }
}

// I lotti dal più vecchio al più nuovo. Senza data di carico è la giacenza
// che c'era già quando il lotto è stato scritto: viene prima di tutti.
function inOrdine(item) {
  return Object.entries(item?.lotti || {})
    .filter(([, l]) => l && typeof l === 'object')
    .map(([id, l]) => ({ id, ...l, qty: r6(l.qty) }))
    .sort(
      (a, b) =>
        String(a.caricato_il || '').localeCompare(String(b.caricato_il || '')) || a.id.localeCompare(b.id)
    )
}

// Tutti i lotti col loro residuo, dal più vecchio. La parte senza lotto, se
// c'è, sta in testa con `id: null`.
export function lottiConResiduo(item, giacenza = item?.stock) {
  let resta = Math.max(0, r6(giacenza))
  const lotti = inOrdine(item)
  for (let i = lotti.length - 1; i >= 0; i--) {
    const residuo = Math.min(resta, Math.max(0, lotti[i].qty))
    lotti[i] = { ...lotti[i], residuo: r6(residuo) }
    resta = r6(resta - residuo)
  }
  return resta > 0 ? [{ id: null, codice: null, scadenza: null, aperto_il: null, residuo: resta }, ...lotti] : lotti
}

export const lottiInGiacenza = (item) => lottiConResiduo(item).filter((l) => l.residuo > 0)

// CHE LOTTI TOCCA UN MOVIMENTO: la differenza fra i residui di prima e
// quelli di dopo. Una regola sola per vendita, storno, rettifica e conta: lo
// storno torna da sé nel lotto da cui era uscito. Le quantità sono sempre
// positive, come quella del movimento, e il verso lo dice il suo tipo.
// Un prodotto senza lotti non ha niente da dire.
export function lottiMossi(item, delta, giacenza = Number(item?.stock) || 0) {
  if (!item?.lotti || Object.keys(item.lotti).length === 0) return []
  const chiave = (l) => l.id ?? ''
  const prima = new Map(lottiConResiduo(item, giacenza).map((l) => [chiave(l), l]))
  const dopo = new Map(lottiConResiduo(item, giacenza + Number(delta)).map((l) => [chiave(l), l]))
  return [...new Set([...prima.keys(), ...dopo.keys()])]
    .map((k) => {
      const l = prima.get(k) || dopo.get(k)
      const qty = Math.abs(r6((dopo.get(k)?.residuo || 0) - (prima.get(k)?.residuo || 0)))
      return { id: l.id, codice: l.codice ?? null, qty }
    })
    .filter((l) => l.qty > 0)
}

// IL RESO AL FORNITORE NON È UN CONSUMO: esce il lotto che si rende, di
// solito l'ultimo arrivato, non il più vecchio. Si toglie dalla quantità di
// QUEL lotto insieme alla giacenza, e i residui degli altri restano com'erano.
// Torna null se nel lotto non ce n'è abbastanza.
export function resoDelLotto(item, qty, id) {
  const lotto = lottiInGiacenza(item).find((l) => l.id === id)
  if (!lotto || r6(qty) > lotto.residuo) return null
  return { id: lotto.id, codice: lotto.codice ?? null, qty: r6(qty) }
}

// I lotti finiti più vecchi, da togliere al prossimo carico.
export function lottiDaTogliere(item) {
  const finiti = lottiConResiduo(item).filter((l) => l.id && !(l.residuo > 0))
  return finiti.slice(0, Math.max(0, finiti.length - LOTTI_FINITI_TENUTI)).map((l) => l.id)
}

// ── DA CONSUMARE ENTRO (REQ-MAG-057) ─────────────────────────────────
// La scadenza della confezione, oppure i giorni di decadimento contati
// dall'apertura: vale la prima che arriva. Date 'YYYY-MM-DD'; null se non
// si sa.
export function consumareEntro(lotto, item) {
  const giorni = Number(item?.decadimento_giorni) || 0
  const daAperto = lotto?.aperto_il && giorni > 0 ? shiftDay(lotto.aperto_il, giorni) : null
  return [lotto?.scadenza, daAperto].filter(Boolean).sort()[0] ?? null
}

export function statoScadenza(entro, oggi) {
  if (!entro) return null
  if (entro < oggi) return 'scaduto'
  return entro <= shiftDay(oggi, GIORNI_AVVISO_SCADENZA) ? 'in_scadenza' : null
}

// Una data 'YYYY-MM-DD' come si legge. A mezzogiorno, perché a mezzanotte il
// fuso la sposterebbe al giorno prima.
export const dataBreve = (giorno) =>
  giorno
    ? new Date(`${giorno}T12:00:00`).toLocaleDateString(formatoAttivo(), { day: '2-digit', month: '2-digit', year: '2-digit' })
    : ''

// L'ELENCO DELLE SCADENZE: solo quello che c'è ancora in giacenza, dalla
// data più vicina. Il prodotto non esce dal menù da solo: «dovrebbe sempre
// deciderlo il gestore» (Daniele, 16/11/2026).
export function scadenzeDiMagazzino(items, oggi) {
  const out = []
  for (const item of items || []) {
    if (!item?.lotti) continue
    for (const lotto of lottiInGiacenza(item)) {
      const entro = consumareEntro(lotto, item)
      const stato = statoScadenza(entro, oggi)
      if (stato) out.push({ item, lotto, entro, stato })
    }
  }
  return out.sort((a, b) => a.entro.localeCompare(b.entro))
}

// ── LE CASELLE DELLA SCHEDA ──────────────────────────────────────────
// Una riga per lotto in giacenza, coi campi da compilare.
export const righeLotti = (item) =>
  lottiInGiacenza(item).map((l) => ({
    id: l.id,
    residuo: l.residuo,
    codice: l.codice ?? '',
    scadenza: l.scadenza ?? '',
    aperto_il: l.aperto_il ?? '',
  }))

// Cosa scrivere sul prodotto dopo la modifica: SOLO i campi cambiati, col
// loro percorso. Riscrivere la mappa intera cancellerebbe il carico che un
// altro terminale ha fatto a scheda aperta. La parte senza lotto ne diventa
// uno appena le si scrive qualcosa, senza data di carico: resta la più
// vecchia.
export function patchLotti(item, righe, nuovoId = nuovoIdLotto) {
  const patch = {}
  const prima = new Map(righeLotti(item).map((r) => [r.id, r]))
  for (const r of righe || []) {
    const campi = ['codice', 'scadenza', 'aperto_il']
    if (!r.id) {
      if (campi.some((c) => testo(r[c]))) patch[`lotti.${nuovoId()}`] = nuovoLotto({ ...r, qty: r.residuo })
      continue
    }
    const era = prima.get(r.id)
    if (!era) continue
    for (const c of campi) if (testo(r[c]) !== testo(era[c])) patch[`lotti.${r.id}.${c}`] = testo(r[c])
  }
  return patch
}
