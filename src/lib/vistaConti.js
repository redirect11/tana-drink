// ── DOVE SI TORNA USCENDO DA UN CONTO (REQ-TAVOLI-003) ───────────────
//
// Chi lavora dalla pianta dei tavoli apre un conto, batte e torna: deve
// ritrovarsi sulla pianta, non sulla coda. L'ultima delle due schermate
// guardate si ricorda per la sessione, su questo terminale.

const CHIAVE = 'drink:vista-conti'

export function ricordaVistaConti(vista) {
  try {
    sessionStorage.setItem(CHIAVE, vista)
  } catch {
    /* niente memoria: si torna alla coda, come sempre */
  }
}

export function indirizzoConti() {
  try {
    if (sessionStorage.getItem(CHIAVE) === 'tavoli') return '/bar?tab=tavoli'
  } catch {
    /* come sopra */
  }
  return '/bar'
}
