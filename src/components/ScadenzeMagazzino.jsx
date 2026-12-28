import { useMemo, useState } from 'react'
import Icona from './Icona.jsx'
import { scadenzeDiMagazzino, dataBreve } from '../lib/lotti.js'
import { businessDayKey } from '../lib/businessDay.js'
import { formatPezzi } from '../lib/inventory.js'
import { tr } from '../lib/lingua.js'

// ── QUELLO CHE STA PER SCADERE (REQ-MAG-057) ─────────────────────────
// «Un avviso e un elenco» (Daniele, 16/11/2026): sta in cima ai prodotti e
// c'è solo quando c'è qualcosa da dire. Il prodotto non esce dal menù da
// solo. Toccando una riga si apre la sua scheda.
export default function ScadenzeMagazzino({ items, onApri }) {
  const [aperto, setAperto] = useState(false)
  const righe = useMemo(() => scadenzeDiMagazzino(items, businessDayKey(new Date())), [items])
  if (righe.length === 0) return null
  const scaduti = righe.filter((r) => r.stato === 'scaduto').length

  return (
    <div className="card" style={{ marginTop: 8, padding: 10 }}>
      <button
        type="button"
        className="btn ghost small block"
        aria-expanded={aperto}
        onClick={() => setAperto((v) => !v)}
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <span>
          <Icona nome="avviso" gruppo="segnali" /> <strong>{tr('Scadenze')}</strong>{' '}
          {scaduti > 0 && tr('scaduti: {n}', { n: scaduti })}
          {scaduti > 0 && righe.length > scaduti && ' · '}
          {righe.length > scaduti && tr('entro 7 giorni: {n}', { n: righe.length - scaduti })}
        </span>
        <span aria-hidden="true">{aperto ? '▴' : '▾'}</span>
      </button>
      {aperto &&
        righe.map((r) => (
          <button
            type="button"
            key={`${r.item.id}-${r.lotto.id}`}
            className="tendina-voce"
            onClick={() => onApri(r.item)}
          >
            <span>
              {r.item.name}
              <span className="muted small">
                {' · '}
                {r.lotto.codice ? tr('lotto {codice}', { codice: r.lotto.codice }) : tr('lotto senza codice')}
                {` · ${formatPezzi(r.lotto.residuo)} pz`}
              </span>
            </span>
            <span className={r.stato === 'scaduto' ? 'badge-low' : 'muted small'}>
              {r.stato === 'scaduto'
                ? tr('scaduto il {data}', { data: dataBreve(r.entro) })
                : tr('entro il {data}', { data: dataBreve(r.entro) })}
            </span>
          </button>
        ))}
    </div>
  )
}
