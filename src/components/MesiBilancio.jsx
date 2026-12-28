import { useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchOrdersBetween,
  fetchVenditeStoriche,
  fetchFoglioMese,
  fetchDrinks,
  fetchInventoryItems,
  fetchSupplierInvoices,
  fetchAltreSpese,
  subscribeStaffHoursRange,
  subscribeStaffShiftsRange,
  subscribeStaffRates,
  subscribeMinimiExtra,
  salvaExtraMinimo,
  subscribeSettings,
  settingsIniziali,
} from '../lib/api.js'
import { businessDayKey } from '../lib/businessDay.js'
import { normalizeEntries } from '../lib/ore.js'
import { payrollReport, tariffePer } from '../lib/paghe.js'
import { revenueByDay } from '../lib/stats.js'
import { unisciVendite } from '../lib/venditeStoriche.js'
import { macroMonthlyReport } from '../lib/macroStats.js'
import { riepilogoMesi } from '../lib/riepilogoFornitori.js'
import { colonneDelBilancio, nomeDelPeriodo, spostaGiorno } from '../lib/periodiBilancio.js'
import { paghePerGiorno, tabellaDelMese } from '../lib/bilancioMesi.js'
import { formatPrice } from '../lib/orderStatus.js'
import Didascalia from './Didascalia.jsx'
import Soffietto from './Soffietto.jsx'
import { tr } from '../lib/lingua.js'

// BILANCIO → MESI (REQ-CASSA-011): il mese come il foglio di ANALISI DATI,
// per settimane, con minimo, incassato e differenza giorno per giorno, e
// sotto i conti del mese. Il conto sta in lib/bilancioMesi.js; qui si legge
// quello che serve e lo si dispone.

const euro = (v) => (v == null ? '—' : formatPrice(v))
const perc = (v) => (v == null ? '—' : `${String(v).replace('.', ',')}%`)
// La differenza dice il verso col segno e coi colori di stato, non col
// rosso: in questa app il rosso è annullato o errore (DESIGN.md).
const colore = (d) => (d == null ? undefined : { color: d < 0 ? 'var(--warn)' : 'var(--ok)' })

export default function MesiBilancio() {
  const [settings, setSettings] = useState(settingsIniziali)
  useEffect(() => subscribeSettings(setSettings, () => {}), [])
  const cutoff = settings.business_day_cutoff_hour
  const oggi = businessDayKey(new Date(), cutoff)
  // Il primo del mese mostrato; le frecce lo spostano di un mese intero.
  const [dal, setDal] = useState(() => `${oggi.slice(0, 7)}-01`)
  const mese = dal.slice(0, 7)
  const al = useMemo(() => colonneDelBilancio('mese', dal).at(-1).al, [dal])

  // Quello che non dipende dal mese: si legge una volta.
  const [fissi, setFissi] = useState(null)
  const [errore, setErrore] = useState(null)
  useEffect(() => {
    let vivo = true
    Promise.all([
      fetchDrinks({}),
      fetchInventoryItems(),
      fetchSupplierInvoices({ limit: 500 }).catch(() => []),
      fetchAltreSpese({ limit: 500 }).catch(() => []),
    ])
      // Del Riepilogo di Fornitori serve il totale del mese (merce + altre
      // spese): ordini e fornitori servono solo alla colonna «senza
      // fattura», che qui non c'è.
      .then(([drinks, items, fatture, spese]) => {
        if (vivo) setFissi({ drinks, items, riepilogo: riepilogoMesi({ fatture, spese }) })
      })
      .catch((e) => vivo && setErrore(e.message))
    return () => {
      vivo = false
    }
  }, [])

  // Le ore e le tariffe: le stesse dell'Ore del personale.
  const [ore, setOre] = useState([])
  const [timbrature, setTimbrature] = useState([])
  const [tariffe, setTariffe] = useState([])
  useEffect(() => subscribeStaffRates(setTariffe, () => {}), [])
  useEffect(() => subscribeStaffHoursRange(dal, al, setOre, () => {}), [dal, al])
  useEffect(() => subscribeStaffShiftsRange(dal, al, setTimbrature, () => {}), [dal, al])
  // L'extra del minimo (REQ-STAFF-015), in ascolto: scritto, si vede subito.
  const [extra, setExtra] = useState({})
  useEffect(() => subscribeMinimiExtra(mese, setExtra, () => {}), [mese])
  // Il giorno di cui si sta scrivendo l'extra.
  const [inModifica, setInModifica] = useState(null)

  // I conti del mese (app e Tiller) e il foglio, se il mese ce l'ha. I mesi
  // già visti restano in mano: avanti e indietro con le frecce non rilegge.
  const giaLetti = useRef(new Map())
  const [delMese, setDelMese] = useState(null) // { mese, app, storiche, foglio }
  useEffect(() => {
    const letto = giaLetti.current.get(`${mese}|${cutoff}`)
    if (letto) {
      setDelMese(letto)
      return undefined
    }
    let vivo = true
    Promise.all([fetchOrdersBetween(dal, al, cutoff), fetchVenditeStoriche(dal, al), fetchFoglioMese(mese)])
      .then(([app, storiche, foglio]) => {
        const dati = { mese, app, storiche, foglio }
        giaLetti.current.set(`${mese}|${cutoff}`, dati)
        if (vivo) setDelMese(dati)
      })
      .catch((e) => vivo && setErrore(e.message))
    return () => {
      vivo = false
    }
  }, [mese, dal, al, cutoff])

  // LE VENDITE DEL MESE e il costo di ciò che si è venduto: non cambiano con
  // una timbratura, quindi stanno per conto loro.
  const vendite = useMemo(() => {
    if (!fissi || delMese?.mese !== mese) return null
    const ordini = unisciVendite(delMese.app, delMese.storiche, { drinks: fissi.drinks, cutoffHour: cutoff, dal, al })
    const venduto = macroMonthlyReport({
      orders: ordini,
      drinksById: Object.fromEntries(fissi.drinks.map((d) => [d.id, d])),
      itemsById: Object.fromEntries(fissi.items.map((i) => [i.id, i])),
      macros: [],
      months: [mese],
      cutoffHour: cutoff,
      saleVat: settings.sale_vat,
    }).grand
    return { incassi: new Map(revenueByDay(ordini, cutoff).map((g) => [g.id, g.incasso])), venduto }
  }, [fissi, delMese, mese, dal, al, cutoff, settings.sale_vat])

  // LE PAGHE: seguono ore, timbrature e tariffe, che arrivano dal vivo.
  const paghe = useMemo(() => {
    const voci = normalizeEntries(ore, timbrature)
    const perVoce = tariffePer(tariffe)
    return { perGiorno: paghePerGiorno(voci, perVoce, oggi), busta: payrollReport(voci, perVoce) }
  }, [ore, timbrature, tariffe, oggi])

  const tabella = useMemo(() => {
    if (!vendite) return null
    const riga = fissi.riepilogo.find((r) => r.mese === mese)
    return tabellaDelMese({
      mese,
      incassi: vendite.incassi,
      foglio: delMese.foglio,
      paghe: paghe.perGiorno,
      extra,
      stipendi: paghe.busta.oreTotali > 0 ? paghe.busta.totale : null,
      stipendiParziali: paghe.busta.parziale,
      spese: riga ? riga.totale : null,
      incassoNetto: vendite.venduto.incasso,
      costoVenduto: vendite.venduto.costo,
      oggi,
    })
  }, [vendite, paghe, extra, fissi, delMese, mese, oggi])

  if (errore) return <div className="banner">{tr('Errore: {errore}', { errore })}</div>

  return (
    <div>
      <div className="row between" style={{ alignItems: 'center', marginBottom: 10 }}>
        <button className="btn ghost small" aria-label={tr('Mese precedente')} onClick={() => setDal(spostaGiorno('mese', dal, -1))}>
          ←
        </button>
        <strong style={{ fontSize: '1.1rem' }}>{nomeDelPeriodo('mese', dal)}</strong>
        <button className="btn ghost small" aria-label={tr('Mese successivo')} onClick={() => setDal(spostaGiorno('mese', dal, 1))}>
          →
        </button>
      </div>

      <Spiegazione />

      {!tabella && <div className="empty">{tr('Carico il mese…')}</div>}
      {tabella && (
        <>
          {tabella.settimane.map((s) => (
            <Settimana key={s.label} settimana={s} onMinimo={setInModifica} />
          ))}
          <Totali totali={tabella.totali} />
        </>
      )}
      {inModifica && (
        <ExtraMinimo
          giorno={inModifica}
          onSalva={(valore) => {
            salvaExtraMinimo(mese, inModifica.giorno, valore)
            setInModifica(null)
          }}
          onChiudi={() => setInModifica(null)}
        />
      )}
    </div>
  )
}

function Settimana({ settimana: s, onMinimo }) {
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="row between" style={{ alignItems: 'baseline', marginBottom: 6 }}>
        <strong>
          {s.label} <span className="muted small">{s.sotto}</span>
        </strong>
        <span className="muted small">
          {tr('minimo|Differenza')}: <strong style={colore(s.tot.differenza)}>{euro(s.tot.differenza)}</strong>
        </span>
      </div>
      <div className="table-scroll">
        <table className="macro-tab">
          <thead>
            <tr>
              <th className="rowhead"></th>
              {s.giorni.map((g) => (
                <th key={g.giorno}>
                  {g.nome}
                  {g.nota && <div className="muted">{g.nota}</div>}
                </th>
              ))}
              <th className="tot">TOT</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className="rowhead">{tr('Minimo')}</th>
              {s.giorni.map((g) => (
                <td key={g.giorno}>
                  {/* Nei mesi dell'app il minimo si tocca per scriverne
                      l'extra; quello dei fogli è di Flavio e resta. */}
                  {g.composizione ? (
                    <button
                      type="button"
                      className="btn ghost small"
                      aria-label={tr('Extra del minimo, {giorno}', { giorno: g.nome })}
                      onClick={() => onMinimo(g)}
                    >
                      {euro(g.minimo)}
                    </button>
                  ) : (
                    euro(g.minimo)
                  )}
                </td>
              ))}
              <td className="tot">{euro(s.tot.minimo)}</td>
            </tr>
            <tr className="r-inc">
              <th className="rowhead">{tr('Incassato')}</th>
              {s.giorni.map((g) => (
                <td key={g.giorno}>{euro(g.incassato)}</td>
              ))}
              <td className="tot">{euro(s.tot.incassato)}</td>
            </tr>
            <tr className="r-mar">
              <th className="rowhead">{tr('minimo|Differenza')}</th>
              {s.giorni.map((g) => (
                <td key={g.giorno} style={colore(g.differenza)}>
                  {euro(g.differenza)}
                </td>
              ))}
              <td className="tot" style={colore(s.tot.differenza)}>
                {euro(s.tot.differenza)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Totali({ totali: t }) {
  const riga = (label, valore, nota = null, stile) => (
    <div className="summary-row">
      <span className="muted">
        {label}
        {nota && <span className="small"> · {nota}</span>}
      </span>
      <strong style={stile}>{valore}</strong>
    </div>
  )
  return (
    <div className="card macro-total" style={{ marginBottom: 12 }}>
      <strong>Σ {tr('Il mese')}</strong>
      <div className="summary-rows" style={{ marginTop: 6 }}>
        {riga(tr('Incassi'), euro(t.incassi))}
        {riga(
          tr('Stipendi'),
          euro(t.stipendi),
          t.dalFoglio.stipendi
            ? tr('dal foglio')
            : t.stipendi == null
              ? tr('ore non registrate')
              : t.stipendiParziali
                ? tr('dalle ore, parziali: manca qualche tariffa')
                : tr('dalle ore')
        )}
        {riga(
          tr('Spese'),
          euro(t.spese),
          t.dalFoglio.spese ? tr('dal foglio') : t.spese == null ? tr('nessuna registrata') : tr('merce e altre spese')
        )}
        {riga(tr('Netto'), euro(t.netto), null, colore(t.netto))}
        {riga(tr('Differenza dal minimo'), euro(t.differenza), null, colore(t.differenza))}
        {riga(tr('Costo del lavoro'), perc(t.costoLavoroPct))}
        {riga(tr('Prime cost'), perc(t.primeCostPct))}
      </div>
    </div>
  )
}

// L'EXTRA DEL MINIMO DI UN GIORNO (REQ-STAFF-015): il minimo è il costo del
// personale di quel giorno più questo. Lo scrive l'admin; vuoto o zero lo
// toglie.
function ExtraMinimo({ giorno, onSalva, onChiudi }) {
  const [valore, setValore] = useState(giorno.composizione.extra ? String(giorno.composizione.extra) : '')
  const extraOra = Number(String(valore).replace(',', '.')) || 0
  const paghe = giorno.composizione.paghe
  return (
    <div className="overlay confirm-overlay" onClick={onChiudi}>
      <div
        className="confirm-box"
        role="dialog"
        aria-label={tr('Minimo di {giorno}', { giorno: giorno.nome })}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ marginTop: 0 }}>{tr('Minimo di {giorno}', { giorno: giorno.nome })}</h3>
        <div className="summary-rows">
          <div className="summary-row">
            <span className="muted">{tr('Paghe del personale')}</span>
            <span>{paghe == null ? tr('nessuna ora registrata') : formatPrice(paghe)}</span>
          </div>
          <div className="summary-row">
            <span className="muted">{tr('Minimo con l’extra')}</span>
            <strong>{formatPrice((paghe || 0) + extraOra)}</strong>
          </div>
        </div>
        <label htmlFor="extra-minimo" style={{ display: 'block', marginTop: 10 }}>
          {tr('Extra (€)')}
        </label>
        <input
          id="extra-minimo"
          type="number"
          inputMode="decimal"
          min="0"
          step="10"
          value={valore}
          onChange={(e) => setValore(e.target.value)}
        />
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn ghost grow" onClick={onChiudi}>
            {tr('Annulla')}
          </button>
          <button type="button" className="btn grow" onClick={() => onSalva(extraOra)}>
            {tr('Salva')}
          </button>
        </div>
      </div>
    </div>
  )
}

// COSA MISURA LA TABELLA, a scomparsa (REQ-UI-029), nel registro del
// gestionale. Prime cost e costo del lavoro sono le righe che il foglio non
// aveva, e che senza una frase non si sanno leggere (REQ-CASSA-011).
function Spiegazione() {
  return (
    <Soffietto titolo={tr('Cosa misura questa tabella')}>
      <Didascalia>
        {tr(
          'Il mese giorno per giorno, diviso per settimane come i fogli mensili di analisi: minimo (quanto il locale doveva fare quella sera), incassato (quanto ha fatto: i conti dell’app e, fino all’agosto 2026, quelli di Tiller, per giornata commerciale) e differenza. Sopra il giorno, le note del foglio.'
        )}
      </Didascalia>
      <Didascalia>
        <strong>{tr('Da dove viene il minimo.')}</strong>{' '}
        {tr(
          'Nei mesi dei fogli (gennaio 2025 – luglio 2026) è quello scritto nel foglio. Nei mesi dell’app è il costo del personale di quel giorno — ore effettive per i giorni passati, turni programmati per quelli a venire, alla paga in vigore — più l’extra deciso da un Livello A, che si scrive toccando il minimo del giorno. Un giorno senza ore e senza extra non ha minimo.'
        )}
      </Didascalia>
      <Didascalia>
        <strong>{tr('Il mese.')}</strong>{' '}
        {tr(
          'Netto = incassi − stipendi − spese. Nei mesi dei fogli stipendi e spese sono quelli del foglio, dove le spese comprendono anche la merce; nei mesi dell’app gli stipendi vengono dalle ore registrate e le spese sono la merce fatturata più le altre spese del Riepilogo di Fornitori. Costo del lavoro: stipendi sull’incassato al netto dell’IVA. Prime cost: stipendi più costo della merce venduta (dalle ricette), sull’incassato al netto dell’IVA — il numero con cui si capisce se il mese è andato.'
        )}
      </Didascalia>
    </Soffietto>
  )
}
