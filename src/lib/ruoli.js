import { conEmoji } from './icone.js'
import { daTradurre, trSegnato } from './lingua.js'

// ── RUOLI ────────────────────────────────────────────────────────────
// Il ruolo vive nei custom claims di Firebase Auth (`token.claims.role`),
// non in Firestore: così le regole del database possono fidarsene senza
// leggere altri documenti.
//
//   admin      comanda tutto, ed è l'unico che può nominare i ruoli
//   bartender  gestionale completo (cassa, inventario, menù, impostazioni)
//   staff      solo gli ordini pronti da servire
//   cliente    chi si registra dal sito: nessun privilegio gestionale
//
// "cliente" non è un claim: è l'assenza di claim. Chi si registra da
// /registrati nasce così, e l'admin decide se e cosa diventa.
//
// Prima questi confronti erano sparsi in una decina di file come
// `role === 'bartender'`: aggiungere un ruolo voleva dire trovarli tutti,
// e dimenticarne uno significa una porta aperta o una chiusa per sbaglio.

export const RUOLI = ['admin', 'bartender', 'staff']

// Assegnabili dalla pagina utenti: i tre ruoli più il declassamento a
// cliente (che toglie il claim).
export const RUOLI_ASSEGNABILI = [...RUOLI, 'cliente']

// IL NOME DEL RUOLO CON LA SUA ICONA, nella lingua di chi guarda
// (REQ-UI-039). Era una tabella di etichette già composte al caricamento
// del modulo: tradotte lì, sarebbero rimaste nella lingua di quel momento.
// Qui icona e nome restano separati, e l'etichetta si compone quando si
// disegna. `etichettaRuolo(r)?.split(' ')[0]` è ancora l'emoji del ruolo.
// LIVELLO A, B, C, D (REQ-STAFF-021). Flavio, 04/12/2026: «sostituire le
// diciture Admin Bartender Staff Cliente … lasciando inalterate le
// funzioni». Cambia la parola a schermo e basta: nei claim, nelle regole del
// database e nel codice i ruoli restano quelli. Che mestiere fa la persona lo
// dice il testo scritto a mano (`mansione`), che non dà nessun permesso.
const RUOLO_VOCE = {
  admin: { icona: 'premium', nome: daTradurre('Livello A') },
  bartender: { icona: 'menu', nome: daTradurre('Livello B') },
  staff: { icona: 'servizio', nome: daTradurre('Livello C') },
  cliente: { icona: 'clienti', nome: daTradurre('Livello D') },
}

const voceDi = (role) => (Object.hasOwn(RUOLO_VOCE, role ?? '') ? RUOLO_VOCE[role] : null)

// Solo il nome, dove l'icona non ci va: la storia di un conto.
export function nomeRuolo(role) {
  const v = voceDi(role)
  return v ? trSegnato(v.nome) : undefined
}

export function etichettaRuolo(role) {
  const v = voceDi(role)
  return v ? conEmoji(v.icona, trSegnato(v.nome)) : undefined
}

// Il ruolo scritto a mano: una riga sola, senza spazi di troppo, corta
// quanto sta accanto al nome sul telefono. La Function taglia allo stesso
// modo (functions/lib/staff-service.js).
export const MANSIONE_MAX = 40
export const mansionePulita = (testo) =>
  String(testo ?? '').replace(/\s+/g, ' ').trim().slice(0, MANSIONE_MAX).trim()

// «Livello B · Barman»: il livello e, se c'è, il ruolo scritto.
export function etichettaPersona(role, mansione) {
  const livello = etichettaRuolo(role) ?? role ?? ''
  const testo = mansionePulita(mansione)
  return testo ? `${livello} · ${testo}` : livello
}

export const RUOLO_DESCRIZIONE = {
  admin: daTradurre('Accesso completo, e in più assegna i livelli agli altri utenti.'),
  bartender: daTradurre('Gestionale completo: cassa, ordini, inventario, menù, impostazioni.'),
  staff: daTradurre('Solo gli ordini pronti da servire e i propri ordini.'),
  cliente: daTradurre('Nessun accesso al gestionale: vede il menù e i suoi ordini.'),
}

// Ruolo effettivo: qualunque cosa non sia un ruolo noto è un cliente.
export function normalizzaRuolo(role) {
  return RUOLI.includes(role) ? role : 'cliente'
}

export function isAdmin(role) {
  return role === 'admin'
}

// GESTORE = accesso completo al gestionale. Admin e bartender fanno le
// stesse cose; l'admin in più nomina i ruoli.
export function isGestore(role) {
  return role === 'admin' || role === 'bartender'
}

// BANCO: chi sta allo shaker. Può quanto l'admin, ma non guarda le stesse
// cose: all'admin interessa com'è messo il CONTO — in corso, chiuso,
// annullato — mentre a chi prepara interessa il LAVORO, cioè le COMANDE,
// una per una, nel passo in cui stanno. È questa distinzione a decidere
// cosa mostrano le corsie della coda, e sta qui perché i ruoli si
// confrontano in un posto solo.
export function isBanco(role) {
  return role === 'bartender'
}

// SALA: chi serve ai tavoli e basta. Vede solo i drink pronti da portare,
// non la cassa.
export function isSala(role) {
  return role === 'staff'
}

// Chi appartiene al personale, a qualunque titolo (contrapposto al cliente).
export function isPersonale(role) {
  return isGestore(role) || isSala(role)
}

// ── LA SALA SERVE, NON PREPARA ─────────────────────────────────────────
// Chi sta in sala VEDE a che punto sono le preparazioni — gli serve per
// sapere cosa portare — ma non le comanda. L'unico passo che può segnare è
// «servito», perché è lui a portare il drink al tavolo: prendere in carico,
// segnare pronto, tornare indietro, dividere una comanda e annullarla sono
// di chi versa.
//
// Il passo si confronta con la stringa e non con la costante di
// `orderStatus.js`: quel modulo importa QUESTO, e importarlo di rimando
// chiuderebbe il giro.
const SERVITO = 'ritirato'

// IL METRO È AL CONTRARIO — «non è la sala» invece di «è il banco» — e non
// per pigrizia: queste due servono a spegnere dei tasti mentre il ruolo sta
// ancora tornando dal server. Finché non si sa chi guarda, la schermata
// resta com'era; spegnere per un istante i tasti a chi sta al banco vuol
// dire premere a vuoto proprio nell'istante in cui si apre un conto. A
// decidere davvero sono le regole del database, non questi due tasti.
export function puoSegnare(role, passo) {
  return isSala(role) ? passo === SERVITO : true
}

// Tornare indietro di un passo, dividere una comanda in due, annullarla:
// si rimette mano al lavoro di chi sta allo shaker, e lo fa lui.
// CORREGGERE LE RIGHE NON È PIÙ QUI (REQ-STAFF-020, 30/10/2026): togliere un
// drink o cambiarne la quantità in una comanda già mandata lo fa anche la
// sala, coi limiti del banco — Flavio: «devono avere la possibilità di
// modificare qualsiasi ordine».
export function puoGestireComande(role) {
  return !isSala(role)
}

// SUGLI ORDINI LA SALA LAVORA — aggiunge righe, corregge quantità — ma
// quello che aggiunge deve arrivare al banco come un ticket NUOVO. Infilarlo
// in una comanda che qualcuno sta già preparando vuol dire cambiargli il
// lavoro sotto le mani: si versa un giro e ne è comparso un altro dentro
// lo stesso foglio.
export function aggiunteInComandaNuova(role) {
  return isSala(role)
}
