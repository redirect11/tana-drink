'use strict'

// Logica pura per le notifiche push sugli ordini: decide se e cosa inviare
// quando un ordine cambia stato. Nessuna dipendenza Firebase: testabile.

const CANCEL_PHRASES = {
  bancone: 'Prego recarsi al bancone.',
  staff: 'Lo staff sarà subito da te.',
}

// Chi sta al banco: batte gli ordini di persona, quindi non ha bisogno che
// glieli annuncino. (Stessa coppia di src/lib/ruoli.js: qui non si possono
// importare i moduli del client.)
// Conta le comande di un ordine in un dato stato. Retrocompatibile: i doc
// legacy (senza `comande`) valgono come una sola comanda con lo stato
// dell'ordine.
function countComande(o, status) {
  if (!o) return 0
  if (Array.isArray(o.comande)) return o.comande.filter((c) => c && c.status === status).length
  return o.status === status ? 1 : 0
}

// QUALI comande sono pronte, non quante. Serve a squillare UNA VOLTA SOLA
// per comanda: contarle non basta, perché una comanda riportata indietro e
// rimessa «pronto» fa risalire il totale, e il cliente si prenderebbe il
// secondo squillo per un drink che ha già in mano.
// I conti vecchi non hanno l'elenco delle comande: valgono per uno solo.
function idsPronte(o) {
  if (!o) return []
  if (Array.isArray(o.comande)) {
    return o.comande.filter((c) => c && c.status === 'pronto').map((c, i) => c.id || `#${i}`)
  }
  return o.status === 'pronto' ? ['#legacy'] : []
}

// Dati (before, after) di un documento ordine. Restituisce il messaggio da
// inviare ({ title, body }) oppure null se non va notificato nulla.
//
// Sul «pronto» il messaggio porta anche `comande`: gli identificativi che
// chi invia deve segnare in `pronto_avvisate` sull'ordine, così quello
// squillo non si ripete più per quelle comande.
function decideOrderPush(before, after) {
  if (!after || !after.push_token) return null

  // Una comanda è appena passata a "pronto" (vale anche per le aggiunte a
  // un conto aperto: ogni comanda pronta avvisa il cliente).
  //
  // SOLO COL RITIRO AL BANCO: è l'unico caso in cui il cliente deve fare
  // qualcosa — alzarsi e venire a prendere il drink. Al tavolo ci pensa chi
  // porta il vassoio, e avvisarlo sarebbe un disturbo inutile.
  //
  // UNA VOLTA SOLA PER COMANDA. Al banco succede: si segna «pronto» la
  // comanda sbagliata, la si riporta indietro, la si rimette pronta un
  // minuto dopo. Il cliente non deve ricevere due squilli per lo stesso
  // drink — al secondo si smette di credere al primo. Le comande già
  // annunciate stanno scritte sull'ordine (`pronto_avvisate`); finché quel
  // campo non c'è, l'avviso resta legato al solo passaggio di stato, che è
  // come si comportava prima.
  //
  // CON GLI STATI DI SERVIZIO SPENTI questo passaggio non esiste — nessuna
  // comanda arriva mai a «pronto» — e non parte niente. Non è un caso
  // scoperto: è che non c'è niente da annunciare, perché chi batte l'ordine
  // lo prepara e lo consegna sul momento. La pagina del QR resta comunque
  // aggiornata, ed è quella che il cliente guarda.
  //
  // Il push arriva comunque solo a chi ha ordinato dal menù: gli ordini
  // battuti dallo staff nascono senza push_token.
  if (after.service_mode === 'banco') {
    const prima = idsPronte(before)
    const gia = Array.isArray(after.pronto_avvisate) ? after.pronto_avvisate : []
    const nuove = idsPronte(after).filter((id) => !prima.includes(id) && !gia.includes(id))
    if (nuove.length > 0) {
      return {
        title: '🔔 Il tuo drink è pronto!',
        body: `Ordine #${after.daily_number ?? '—'} pronto al ritiro.`,
        comande: nuove,
      }
    }
  }

  // IL BANCO HA MODIFICATO L'ORDINE (REQ-CLI-009): prezzo o ingredienti
  // cambiati, e il cliente ha un tempo per accettare. Una volta per ogni
  // modifica (`attesa_cliente.dal` cambia a ogni giro del banco).
  const attesaDopo = after.attesa_cliente?.dal ?? null
  if (attesaDopo && attesaDopo !== (before?.attesa_cliente?.dal ?? null) && (after.status ?? 'aperto') === 'aperto') {
    return {
      title: 'Il tuo ordine è stato modificato',
      body: `Ordine #${after.daily_number ?? '—'}: controlla le modifiche e rispondi.`,
    }
  }

  if (!before || before.status === after.status) return null
  if (
    after.status === 'annullato' &&
    after.cancelled_by === 'bartender' &&
    after.cancel_notify === true
  ) {
    const phrase = CANCEL_PHRASES[after.cancel_phrase] || CANCEL_PHRASES.bancone
    const motivo = after.cancel_message ? ` Motivazione: ${after.cancel_message}` : ''
    return {
      title: '⚠️ Problema con il tuo ordine',
      body: `${phrase}${motivo}`,
    }
  }

  return null
}

// Pattern di vibrazione "cerca-persone": forte e riconoscibile.
// Lo stesso pattern è usato dal service worker e dalla pagina.
const STAFF_CALL_VIBRATION = [500, 200, 500, 200, 900]

// Documento staff_calls appena creato → messaggio push per il membro
// dello staff chiamato, o null se non c'è nulla da inviare.
function decideStaffCallPush(call) {
  if (!call) return null
  if (call.status && call.status !== 'pending') return null
  // Mai l'email del chiamante: al massimo il nome.
  const da = call.from_name || null
  // LA SALA CHIAMA IL BANCONE (REQ-STAFF-019): nessuna persona, il ruolo.
  if (call.to_role === 'admin' && !call.to_uid) {
    return {
      title: '📟 Chiamata dalla sala',
      body: call.message
        ? da
          ? `${da}: «${call.message}»`
          : `«${call.message}»`
        : da
          ? `${da} ti chiama. Rispondi sul telefono.`
          : 'Ti chiamano dalla sala. Rispondi sul telefono.',
    }
  }
  if (!call.to_uid) return null
  return {
    title: '📟 Chiamata dal bancone',
    body: call.message
      ? da
        ? `${da}: «${call.message}»`
        : `«${call.message}»`
      : da
        ? `${da} ti sta chiamando. Rispondi sul telefono.`
        : 'Rispondi sul telefono.',
  }
}

// Una comanda e' passata a "pronto": c'e' un drink fermo sul banco che
// aspetta qualcuno.
//
// VALE ANCHE PER IL RITIRO. Prima qui si usciva subito sui conti da
// ritirare al banco, dando per scontato che ci pensasse il cliente. Ma il
// cliente lo avvisiamo solo se ha ordinato dal menu' (e' il `push_token`
// scritto sull'ordine), e un conto battuto al POS non ce l'ha: su quelli
// non partiva niente per nessuno e il drink restava li' (BUG-036).
//
// Chi ha appena premuto «pronto» non ha bisogno che glielo si dica: di
// quello si occupa destinatariPush, col dispositivo di origine.
function decideStaffServePush(before, after) {
  if (!after) return null
  if (countComande(after, 'pronto') <= countComande(before, 'pronto')) return null
  const alBanco = after.service_mode === 'banco'
  const tavolo = after.table_label ? ` · Tavolo ${after.table_label}` : ''
  const nome = after.customer_name ? ` — ${after.customer_name}` : ''
  return {
    // Due parole diverse perche' sono due gesti diversi: uno lo si porta,
    // l'altro lo si consegna a chi viene a prenderlo.
    title: alBanco ? '🚶 Drink pronti da consegnare' : '🫱 Drink pronti da servire',
    body: `Ordine #${after.daily_number ?? '—'}${tavolo}${nome}`,
  }
}

// L'ordine è "ricevuto" ed entrato in coda di preparazione? È la stessa
// regola del gestionale (src/lib/payments.js → isAwaitingPayment): un ordine
// con pagamento OBBLIGATORIO non si prepara — e quindi non si notifica —
// finché non risulta pagato.
// COMANDE DA FARE: 'ricevuto' E 'in_preparazione'.
//
// Un ordine battuto al POS NASCE in preparazione — chi lo batte sta gia'
// facendo il drink — mentre quelli dal menu' nascono 'ricevuto'. Guardando
// i soli 'ricevuto', un ordine preso al POS da un altro terminale non
// risultava mai «nuovo in coda» e al banco non arrivava niente: e' il caso
// visto al banco, un admin che batte dal telefono e il tablet muto.
const DA_FARE = ['ricevuto', 'in_preparazione']

function comandeDaFare(o) {
  return DA_FARE.reduce((n, st) => n + countComande(o, st), 0)
}

// QUALI comande sono da fare, non quante. Contarle non basta: col cliente
// che ordina, «ricevuto» e «in preparazione» sono due momenti diversi —
// arriva l'ordine, poi qualcuno lo prende in mano — e un totale che non
// cambia non saprebbe distinguere «e' avanzata quella di prima» da «ne e'
// arrivata una nuova». Si guardano gli identificativi: avvisa solo quello
// che prima non c'era.
// I conti vecchi non hanno l'elenco delle comande: valgono per uno solo.
// Una comanda SENZA RIGHE non è lavoro da fare: è quello che resta di un
// drink battuto e tolto (BUG-159). Quelle senza l'elenco delle righe sono
// le vecchie, e contano come prima.
const haRighe = (c) => !Array.isArray(c.items) || c.items.length > 0

function idsDaFare(o, { soloConRighe = true } = {}) {
  if (!o) return []
  if (Array.isArray(o.comande)) {
    // L'indice si prende prima del filtro: è l'id di riserva di una comanda
    // vecchia, e deve restare lo stesso fra il conto di prima e quello dopo.
    return o.comande.flatMap((c, i) =>
      c && DA_FARE.includes(c.status) && (!soloConRighe || haRighe(c)) ? [c?.id || `#${i}`] : []
    )
  }
  return DA_FARE.includes(o.status) ? ['#legacy'] : []
}

// UN CONTO CHE SI STA ANCORA BATTENDO NON È UN ORDINE NUOVO (BUG-159). Al
// POS il conto nasce al primo tocco (BUG-148) e resta `in_creazione` finché
// chi lo batte non esce: la stampa aspetta quel momento per far uscire la
// comanda completa (comandeDaStampare), e la notifica ora fa lo stesso.
// Prima partiva al primo drink: un ripensamento — battuto e tolto — faceva
// squillare il banco per un conto che poi si annullava. Quando il segno si
// toglie, notifyOrderUpdate vede un conto da fare che prima non c'era, e
// avvisa allora; annullato, non ha più niente da fare e tace.
function isPayableReceived(o) {
  if (!o || o.in_creazione === true || comandeDaFare(o) === 0) return false
  if (o.payment_required && o.payment_status !== 'pagato') return false
  return true
}

// Nuovo ordine da preparare → notifica allo staff al bancone. Vale sia alla
// creazione (before assente) sia quando un ordine fermo in attesa di pagamento
// obbligatorio viene saldato (e solo allora entra in coda). Restituisce il
// messaggio { title, body } o null se non c'è nulla di nuovo da notificare.
function decideNewOrderStaffPush(before, after) {
  // NON SI TACE PER RUOLO, SI TACE PER TERMINALE. Prima qui si buttava via
  // l'avviso di ogni ordine battuto da un admin o da un bartender, dando per
  // scontato che chi ha quel ruolo stia al banco e sappia gia' tutto. Chi
  // gira ai tavoli col telefono e un account da gestore non faceva squillare
  // niente a nessuno: al banco l'ordine arrivava in silenzio.
  // A restare senza avviso e' SOLO il dispositivo che l'ha mandato — sa gia'
  // di averlo mandato — e di quello si occupa destinatariPush().
  if (!isPayableReceived(after)) return null // niente da fare, o pagamento obbligatorio non saldato
  // Se prima il conto era fermo in attesa del pagamento obbligatorio, adesso
  // che e' saldato entra in coda TUTTO INSIEME: e' nuovo per il banco anche
  // se le comande sono le stesse di prima.
  // Sul conto di PRIMA anche le comande svuotate (`soloConRighe: false`):
  // una comanda svuotata è ancora quella che il banco conosce. Si toglie il
  // Mojito e si mette un Gin Tonic nella stessa comanda, e confrontando un
  // «prima» senza di lei col «dopo» che la riporta, il conto — annunciato
  // ore prima — risuonava come nuovo.
  const prima = isPayableReceived(before) ? idsDaFare(before, { soloConRighe: false }) : []
  const nuove = idsDaFare(after).filter((id) => !prima.includes(id))
  if (nuove.length === 0) return null // niente di nuovo in coda
  const tavolo = after.table_label ? ` · Tavolo ${after.table_label}` : ''
  const nome = after.customer_name ? ` — ${after.customer_name}` : ''
  // Aggiunta a un conto già esistente (seconda comanda in poi) vs primo invio.
  // Un conto appena composto è un primo invio anche con due comande: al
  // banco non era ancora arrivato niente.
  const isAddition = Array.isArray(after.comande) && after.comande.length > 1 && before?.in_creazione !== true
  return isAddition
    ? {
        title: '➕ Aggiunta al conto',
        body: `Nuova comanda sull'ordine #${after.daily_number ?? '—'}.${tavolo}${nome}`,
      }
    : {
        title: '🆕 Nuovo ordine',
        body: `Ordine #${after.daily_number ?? '—'} ricevuto.${tavolo}${nome}`,
      }
}

// A CHI MANDARLO. `tokens` sono i dispositivi registrati ({ token, device });
// `dispositivoOrigine` e' il terminale da cui e' partita la cosa che si sta
// annunciando, e quello si salta.
//
// NON SI SMISTA PER RUOLO. Qui c'era un filtro `roles`, e il «pronto da
// servire» partiva solo verso le righe con `role: 'staff'`. Ma quel campo
// non diceva chi fosse la persona: diceva quale SCHERMATA aveva registrato
// il dispositivo, e la schermata dove finiscono tutti e' la coda, che ci
// scriveva 'bartender'. Nessuna riga era mai 'staff', l'elenco restava
// vuoto e non partiva niente: al banco, drink pronti e nessun avviso
// (BUG-036).
//
// Chi porta i drink non e' un ruolo, e' chi in quel momento e' in piedi. Il
// solo taglio che regge e' il TERMINALE: si salta quello che ha appena
// premuto il tasto, perche' sa gia'.
//
// Chi si e' registrato prima che il dispositivo venisse segnato non ha
// `device`: nel dubbio lo si avvisa. Un avviso in piu' si chiude, uno in
// meno e' un drink che non parte.
function destinatariPush(tokens, { dispositivoOrigine = null } = {}) {
  const righe = (tokens || []).filter((t) => t && t.token)
  // SI SALTA IL TELEFONO, NON LA RIGA. Lo stesso apparecchio puo' avere piu'
  // righe: quella nuova col dispositivo scritto e una vecchia intestata alla
  // persona, senza. Scartando solo la riga col dispositivo, la vecchia
  // restava e l'avviso tornava a chi l'ordine l'aveva appena mandato — che
  // e' esattamente quello che non deve succedere. Si guarda il TOKEN: e' il
  // nome dell'apparecchio, comunque sia intestata la riga.
  const suoi = new Set(
    dispositivoOrigine
      ? righe.filter((t) => t.device && t.device === dispositivoOrigine).map((t) => t.token)
      : []
  )
  const visti = new Set()
  return righe
    .filter((t) => !suoi.has(t.token))
    .filter((t) => !(dispositivoOrigine && t.device && t.device === dispositivoOrigine))
    // UNA VOLTA A DISPOSITIVO. Lo stesso telefono puo' comparire due volte:
    // la riga vecchia intestata alla persona e quella nuova intestata al
    // dispositivo. Due righe con lo stesso token vogliono dire due avvisi
    // identici sullo stesso schermo.
    .filter((t) => {
      if (visti.has(t.token)) return false
      visti.add(t.token)
      return true
    })
}

// A CHI È SOSPESO NON SQUILLA NIENTE (REQ-STAFF-022). Flavio, 04/12/2026:
// «quando un utente passa in modalità SOSPESO non gli devono arrivare le
// notifiche». La sospensione chiude l'accesso, ma la riga del suo telefono
// restava in `staff_tokens`.
//
// `utenze` è la risposta di `getUsers` sugli uid delle righe: chi c'è
// ({ uid, disabled }) e chi non esiste più. Null = non si è potuto chiedere:
// si avvisano tutti, perché un avviso in più si chiude e uno in meno è un
// drink che non parte. Una riga senza `uid` (di prima che si scrivesse) resta.
function senzaSospesi(righe, utenze) {
  if (!utenze) return righe || []
  const attivi = new Set((utenze.users || []).filter((u) => !u.disabled).map((u) => u.uid))
  // La riga vecchia dello stesso telefono può non avere `uid`: si riconosce
  // dal token, come in destinatariPush.
  const suoi = new Set((righe || []).filter((r) => r.uid && !attivi.has(r.uid)).map((r) => r.token))
  return (righe || []).filter((r) => (r.uid ? attivi.has(r.uid) : !suoi.has(r.token)))
}

// Gli uid da chiedere, una volta ciascuno e a gruppi: `getUsers` ne accetta
// cento per volta.
function gruppiDiUid(righe, quanti = 100) {
  const uid = [...new Set((righe || []).map((r) => r.uid).filter(Boolean))]
  const gruppi = []
  for (let i = 0; i < uid.length; i += quanti) gruppi.push(uid.slice(i, i + quanti))
  return gruppi
}

module.exports = {
  senzaSospesi,
  gruppiDiUid,
  terminaliDi,
  countComande,
  idsPronte,
  comandeDaFare,
  idsDaFare,
  destinatariPush,
  decideOrderPush,
  decideStaffCallPush,
  destinatariChiamata,
  decideStaffServePush,
  decideNewOrderStaffPush,
  isPayableReceived,
  CANCEL_PHRASES,
  STAFF_CALL_VIBRATION,
}

// ── I TERMINALI DI UNA PERSONA ───────────────────────────────────────
//
// La chiamata cerca-persone deve suonare su TUTTI i terminali di chi viene
// cercato: al banco si lavora con il tablet acceso e il telefono in tasca,
// e non si sa quale ha in mano.
//
// `righe` sono i documenti di `staff_tokens` come stanno scritti: uno per
// DISPOSITIVO, col campo `uid` di chi ci è collegato. Si accettano anche le
// righe vecchie intestate alla persona (id del documento = uid), rimaste in
// giro da prima. Un token può comparire due volte — la stessa riga salvata
// in tutti e due i modi — e mandarlo due volte farebbe vibrare due volte:
// si tiene una volta sola.
// A CHI SUONA UNA CHIAMATA (REQ-STAFF-019): a una persona, o — se la fa la
// sala al bancone — a tutti quelli che sono titolari. `utenti` sono quelli
// di Firebase Auth ({ uid, customClaims, disabled }): il ruolo sta nei claim,
// come per le regole del database. Un account disattivato non suona.
function destinatariChiamata(call, utenti = []) {
  if (!call) return []
  if (call.to_uid) return [call.to_uid]
  if (call.to_role !== 'admin') return []
  return utenti.filter((u) => !u.disabled && u.customClaims?.role === 'admin').map((u) => u.uid)
}

function terminaliDi(righe, uid) {
  if (!uid) return []
  const visti = new Set()
  const fuori = []
  for (const r of righe || []) {
    if (!r || !r.token) continue
    const suo = r.uid === uid || r.id === uid
    if (!suo || visti.has(r.token)) continue
    visti.add(r.token)
    fuori.push(r)
  }
  return fuori
}

