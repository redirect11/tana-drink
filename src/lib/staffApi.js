/* global __DEMO__ */
// Gestione utenze dal gestionale. In produzione passa dalla callable
// `staffAdmin` (Admin SDK: l'elenco lo vede chi gestisce, le nomine solo
// l'admin). In ambiente emulatore parla direttamente con l'Auth emulator
// (nessuna function necessaria nel docker-compose).
import { httpsCallable } from 'firebase/functions'
import { functions } from './firebaseClient.js'
import { RUOLI, mansionePulita } from './ruoli.js'
import { senzaFunctions, MESSAGGI_PIANO } from './limiti.js'

// Nella demo mai l'emulatore: non si parla con nessun server (REQ-FLOTTA-019).
const isEmulator = !__DEMO__ && String(import.meta.env.VITE_USE_FIREBASE_EMULATOR) === 'true'
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
const emulatorAuthHost = `http://${window.location.hostname}:9099/identitytoolkit.googleapis.com`

async function emulatorRequest(path, body) {
  const res = await fetch(`${emulatorAuthHost}/v1/projects/${projectId}/${path}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.error) throw new Error(json.error.message)
  return json
}

// SUL PROFILO LEGGERO (piano Free, REQ-LIC-004) la Function non c'è: non
// la si chiama per farsi dire «not-found», si dice subito perché. Gli
// elenchi tornano vuoti (vedi listStaff): c'è solo il titolare.
const call = (data) =>
  senzaFunctions()
    ? Promise.reject(new Error(MESSAGGI_PIANO.staff))
    : httpsCallable(functions, 'staffAdmin')(data).then((r) => r.data)

// ELENCO STAFF IN CACHE. `listStaff` passa da una Cloud Function: e' lenta e
// vuole la rete, quindi ogni pannello che la apriva mostrava "Carico lo
// staff…" per qualche secondo — e offline non arrivava mai. La lista cambia
// una volta ogni morte di papa: si tiene da parte e la si mostra subito,
// aggiornandola in sottofondo.
const CHIAVE_STAFF = 'drink:staff'
let cacheStaff = null

export function staffFromCache() {
  if (cacheStaff) return cacheStaff
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_STAFF) || 'null')
    if (Array.isArray(v)) cacheStaff = v
  } catch {
    /* niente cache: si aspetta la rete, come prima */
  }
  return cacheStaff
}

function ricordaStaff(list) {
  cacheStaff = Array.isArray(list) ? list : null
  try {
    if (cacheStaff) localStorage.setItem(CHIAVE_STAFF, JSON.stringify(cacheStaff))
  } catch {
    /* memoria piena o negata: pazienza */
  }
}

// Scalda la cache senza che nessuno stia aspettando: si chiama all'apertura
// del gestionale, così quando si aprono i pannelli l'elenco è già lì.
export function preloadStaff() {
  listStaff().catch(() => {})
}

export async function listStaff() {
  if (senzaFunctions()) {
    ricordaStaff([])
    return []
  }
  if (!isEmulator) {
    const users = (await call({ action: 'list' })).users
    ricordaStaff(users)
    return users
  }
  const users = (await utenzeEmulatore()).filter((u) => RUOLI.includes(u.role))
  ricordaStaff(users)
  return users
}

// ELENCO COMPLETO, clienti registrati compresi: è la lista da cui l'admin
// nomina i ruoli. Non finisce nella cache dello staff, che serve ad altro
// (cerca-persone, turni) e non deve gonfiarsi con tutti i clienti.
export async function listUtenti() {
  if (senzaFunctions()) return []
  if (!isEmulator) return (await call({ action: 'list', tutti: true })).users
  return utenzeEmulatore()
}

async function utenzeEmulatore() {
  const res = await emulatorRequest('accounts:query', {})
  return (res.userInfo || []).map((u) => ({
    uid: u.localId,
    email: u.email,
    name: u.displayName || null,
    role: claimEmulatore(u.customAttributes).role || 'cliente',
    mansione: claimEmulatore(u.customAttributes).mansione || null,
    disabled: !!u.disabled,
    created_at: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : null,
    last_login_at: u.lastLoginAt ? new Date(Number(u.lastLoginAt)).toISOString() : null,
  }))
}

export async function createStaff({ email, password, role, name, mansione = '' }) {
  if (!isEmulator) return call({ action: 'create', email, password, role, name, mansione })
  const created = await emulatorRequest('accounts', { email, password })
  await emulatorRequest('accounts:update', {
    localId: created.localId,
    displayName: (name || '').trim() || undefined,
    customAttributes: attributi(role, mansione),
  })
  return { uid: created.localId, email, name: (name || '').trim() || null, role }
}

// `mansione` è il ruolo scritto a mano (REQ-STAFF-021): sta nei claim, che
// scrive solo la Function. Vuoto lo toglie.
export async function setStaffRole(uid, role, mansione = '') {
  if (!isEmulator) return call({ action: 'setRole', uid, role, mansione })
  return emulatorRequest('accounts:update', {
    localId: uid,
    customAttributes: attributi(role, mansione),
  })
}

// Il solo ruolo scritto, che si cambia anche a se stessi: il livello lo
// riprende chi scrive dall'utenza, non dall'elenco che si ha a schermo.
export async function setStaffMansione(uid, mansione) {
  if (!isEmulator) return call({ action: 'setMansione', uid, mansione })
  const utente = (await utenzeEmulatore()).find((u) => u.uid === uid)
  if (!utente) throw new Error('Utente non trovato.')
  return emulatorRequest('accounts:update', { localId: uid, customAttributes: attributi(utente.role, mansione) })
}

// Sospende l'accesso senza cancellare nulla: l'account resta, con i suoi
// turni e le sue ore, ma non entra più. È il gesto giusto per chi non
// lavora più qui — l'eliminazione è definitiva e porta via lo storico.
export async function setStaffDisabled(uid, disabled) {
  if (!isEmulator) return call({ action: 'setDisabled', uid, disabled })
  return emulatorRequest('accounts:update', { localId: uid, disableUser: disabled })
}

export async function removeStaff(uid) {
  if (!isEmulator) return call({ action: 'delete', uid })
  return emulatorRequest('accounts:delete', { localId: uid })
}

// Come fa la Function: declassare a cliente vuol dire togliere il claim del
// ruolo, non scriverne uno.
function attributi(role, mansione) {
  const testo = mansionePulita(mansione)
  return JSON.stringify({ ...(role === 'cliente' ? {} : { role }), ...(testo ? { mansione: testo } : {}) })
}

function claimEmulatore(customAttributes) {
  try {
    return JSON.parse(customAttributes || '{}') || {}
  } catch {
    return {}
  }
}
