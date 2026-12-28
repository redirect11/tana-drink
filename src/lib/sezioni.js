// ── LE SEZIONI DEL GESTIONALE, in un posto solo ──────────────────────
// Le stesse voci servono in due punti che devono dire la stessa cosa: il
// menu laterale e il TITOLO nella barra in alto. Tenute in due elenchi
// separati, prima o poi uno dei due dice «Lista ordini» e l'altro
// «Storico» — e chi legge si chiede se siano due posti diversi.

import { isAdmin, isGestore } from './ruoli.js'
import { voceVisibile } from './licenza.js'
import { stampaConsentita, comandeConsentite } from './limiti.js'
import { daTradurre } from './lingua.js'

// Le voci che il piano può togliere (REQ-LIC-016, REQ-LIC-005): la
// stampante senza la stampa, «Da servire» senza le comande. Senza
// impostazioni, o senza la voce nella licenza, ci sono come sempre.
const PIANO_DELLA_VOCE = { stampante: stampaConsentita, servizio: comandeConsentite }
const nelPiano = (impostazioni, id) => PIANO_DELLA_VOCE[id]?.(impostazioni) ?? true

// Il QUARTO elemento di una voce dice CHI LA VEDE, ed è una funzione di
// `ruoli.js`: dove manca, la voce è di tutto il gestionale. Un flag di
// testo («solo admin») avrebbe rimesso il confronto sul ruolo qui dentro,
// che è la cosa che ruoli.js esiste per evitare.
//
// I NOMI SONO SEGNATI DA TRADURRE (REQ-UI-039): il menu laterale e la barra
// in alto li mostrano con `trSegnato`, nella lingua di chi guarda.
export const NAV_GESTIONALE = [
  ['coda', 'coda', daTradurre('Coda ordini')],
  // LA SALA IN PIANTA (REQ-TAVOLI-003): una pagina sua, chiesta da Flavio il
  // 04/12/2026, accanto agli ordini. Segue il modulo del menù e dei tavoli
  // finché non c'è quello per i ristoranti (REQ-LIC-019).
  ['tavoli', 'tavolo', daTradurre('Tavoli')],
  // La cassa è una sola: dentro ci sono flusso, lista ordini e chiusure
  // (vedi CassaTab). «Lista ordini» aveva una voce sua qui accanto, come
  // se fosse un altro mestiere.
  ['pagamenti', 'cassa', daTradurre('Cassa')],
  // FATTURE AI CLIENTI: funzione premium (REQ-LIC-001), non inclusa per la
  // Tana. Il filtro non è qui accanto al ruolo perché non è una domanda sul
  // ruolo: la voce c'è o non c'è per tutto il locale, e a deciderlo sono le
  // impostazioni — vedi `vociPerRuolo`.
  ['fatture', 'fatture', daTradurre('Fatture')],
  ['stats', 'statistiche', daTradurre('Statistiche')],
  // BILANCIO: i conti del locale — incassi, stipendi, spese, netto del
  // mese. Li guarda chi il locale lo paga, non chi ci lavora: è la prima
  // voce che non basta essere gestori per vedere. Si TOGLIE dal menu, non
  // si nasconde dentro la pagina — una pagina che si apre e poi dice «non
  // puoi» si è già fatta vedere.
  ['bilancio', 'bilancio', daTradurre('Bilancio'), isAdmin],
  ['menu', 'menu', daTradurre('Menù')],
  ['inventario', 'magazzino', daTradurre('Magazzino')],
  // FORNITORI: chi ci vende, cosa gli abbiamo ordinato, cosa gli dobbiamo
  // (anagrafica, ordini, scadenzario). Chiesta dall'utente il 26/08/2026:
  // stavano nel magazzino, che però risponde a «cosa ho sullo scaffale»,
  // mentre queste rispondono a «con chi lavoro e quanto gli devo».
  // SOLO ADMIN, come il Bilancio e per la stessa ragione, già messa a
  // verbale in REQ-MAG-025: ordini e fatture fornitore sono i soldi che
  // ESCONO dal locale, e non sono roba da turno. Finché stavano dentro il
  // magazzino li vedeva ogni gestore, ma per contiguità, non per una
  // scelta. Chi lavora al banco non perde niente di quello che gli serve:
  // un fornitore nuovo si crea ancora dalla tendina del modulo prodotto.
  ['fornitori', 'fornitori', daTradurre('Fornitori'), isAdmin],
  ['staff', 'staff', daTradurre('Staff')],
  ['utenti', 'utenti', daTradurre('Utenti e ruoli')],
  ['vista-cliente', 'vista-cliente', daTradurre('Vista cliente')],
  // IL MARKETPLACE DEI TEMI (REQ-MENU-023): una pagina sua, non un
  // riquadro delle Impostazioni. L'utente, 02/11/2026: «una finestra/pagina
  // nuova che apro per navigare i temi come se fosse un catalogo». Risponde
  // a «che aspetto potrebbe avere il mio menù», non a «come è regolato»
  // (docs/navigazione.md, quando un gruppo diventa una pagina sua).
  ['marketplace', 'marketplace', daTradurre('Marketplace')],
  ['impostazioni', 'impostazioni', daTradurre('Impostazioni')],
]

// La sala parte dalla STESSA coda del banco; «I miei ordini» non è più una
// pagina, è il filtro «Miei» dentro la coda.
// LA STAMPANTE ANCHE ALLA SALA (REQ-STAMPA-020). Flavio, 30/10/2026:
// «bisogna dare allo staff, cioè ad un account staff, la possibilità di
// collegarsi alla stampante, perché sta disabilitato». La sala stampa le
// comande dal suo telefono, ma l'indirizzo, il certificato da accettare e
// la prova di stampa stavano in una pagina che allo staff non si apriva:
// se il telefono non la trovava, si poteva solo «dirlo a chi sta al
// banco». Lo staff vede la parte del collegamento; i dati del locale
// sulla carta restano dei gestori (PrinterSetup, `gestore`).
export const NAV_SALA = [
  ['coda', 'coda', daTradurre('Coda ordini')],
  ['tavoli', 'tavolo', daTradurre('Tavoli')],
  ['servizio', 'servizio', daTradurre('Da servire')],
  ['stampante', 'stampante', daTradurre('Stampante')],
]

// Dove sono finite le sezioni che non ci sono più.
const VECCHI_INDIRIZZI = { storico: 'pagamenti' }

// SIAMO NEL GESTIONALE? Lì in alto c'è il marchio del prodotto, non il nome
// del locale, e il marchio porta alla coda (REQ-UI-035): la coda e le
// sezioni (/bar), il conto al banco (/pos) e il profilo di chi lavora. Le
// pagine dei clienti — la home, il menù anche quando lo apre il personale,
// lo stato di un ordine — restano del locale. Il profilo di chi lavora sta
// qui E fra le pagine con la testata qui sotto: quell'elenco dice chi ha un
// titolo in barra, non chi è del gestionale.
const DEL_GESTIONALE = ['/bar', '/pos', '/profilo-staff']
const sotto = (pathname, p) => pathname === p || String(pathname || '').startsWith(`${p}/`)
export const nelGestionale = (pathname) => DEL_GESTIONALE.some((p) => sotto(pathname, p))

// Le pagine fuori dalle sezioni del gestionale che hanno comunque una
// testata visibile. È segnata da tradurre quella del gestionale; le altre
// sono pagine dei clienti, dove traduce il browser (REQ-CLI-010).
const FUORI = [
  ['/profilo-staff', 'profilo', daTradurre('Il mio profilo')],
  ['/profilo', 'profilo', 'Il mio profilo'],
  ['/ordini', 'miei-ordini', 'I miei ordini'],
  ['/accedi', 'accedi', 'Accesso'],
  ['/registrati', 'nuovo-ordine', 'Registrazione'],
]

// IL TITOLO STA NELLA BARRA, non dentro la pagina: una riga di titolo in
// cima al contenuto è una riga in meno di contenuto, e su un tablet al banco
// si vede. Torna { icona, titolo } oppure null dove non serve — la coda è la
// schermata di partenza e si presenta da sé, il menù e le schermate del
// conto hanno già il loro.
export function titoloPagina(pathname = '', search = '') {
  if (pathname.startsWith('/bar')) {
    const tab = new URLSearchParams(search).get('tab') || 'coda'
    if (tab === 'coda') return null
    // Gli indirizzi VECCHI non restano senza nome: `?tab=storico` era la
    // lista ordini, che adesso è una sottosezione della cassa — e i
    // collegamenti salvati e i messaggi ce l'hanno ancora dentro.
    const effettivo = VECCHI_INDIRIZZI[tab] || tab
    const voce =
      NAV_GESTIONALE.find(([id]) => id === effettivo) ||
      NAV_SALA.find(([id]) => id === effettivo)
    return voce ? { icona: voce[1], titolo: voce[2] } : null
  }
  const voce = FUORI.find(([p]) => sotto(pathname, p))
  return voce ? { icona: voce[1], titolo: voce[2] } : null
}

// ── CHI VEDE COSA ────────────────────────────────────────────────────
// Le voci del menu per un ruolo. Il filtro sta QUI e non in StaffDrawer:
// il menu non è l'unico posto che deve saperlo — l'indirizzo `?tab=…` si
// scrive anche a mano — e due filtri scritti in due punti diversi prima o
// poi dicono cose diverse.
// DUE DOMANDE DIVERSE, e stanno tutt'e due qui:
// · CHI SEI — il quarto elemento della voce, funzione di `ruoli.js`;
// · COSA HA IL LOCALE — le funzioni premium (`lib/licenza.js`), che valgono
//   per tutti allo stesso modo.
// `impostazioni` sono quelle del bar, già in cache da chi chiama: nessuna
// lettura nuova. Se non arrivano, passa solo quello che è incluso di suo —
// e non si vede lampeggiare una voce che poi sparisce.
// È il pezzo che la Fase 3 del piano di sbrandizzazione chiede a questo
// file: le voci del gestionale compaiono solo se il modulo è attivo.
export function vociPerRuolo(role, impostazioni = null) {
  if (!isGestore(role)) return NAV_SALA.filter(([id]) => voceVisibile(impostazioni, id) && nelPiano(impostazioni, id))
  return NAV_GESTIONALE.filter(
    ([id, , , vede]) => (!vede || vede(role)) && voceVisibile(impostazioni, id) && nelPiano(impostazioni, id)
  )
}

// Una sezione del gestionale si può aprire con questo ruolo? Togliere la
// voce dal menu non basta: `?tab=bilancio` battuto a mano, o un
// collegamento salvato quando si era admin, ci arriverebbero lo stesso.
export function sezioneConsentita(id, role, impostazioni = null) {
  // UN VECCHIO INDIRIZZO SI CONTROLLA PER DOVE PORTA (BUG-131): `storico` è
  // la Cassa, che è di base, ma è anche il nome della sottosezione «Storico
  // inventari», che è del modulo Inventario. Controllato col suo nome, senza
  // l'inventario il collegamento salvato alla Cassa finiva sulla coda.
  id = VECCHI_INDIRIZZI[id] || id
  const voce = NAV_GESTIONALE.find(([v]) => v === id)
  if (voce?.[3] && !voce[3](role)) return false
  // E una funzione che il locale non ha non si apre nemmeno a chi avrebbe
  // il ruolo giusto: la voce non c'è per nessuno.
  return voceVisibile(impostazioni, id) && nelPiano(impostazioni, id)
}
