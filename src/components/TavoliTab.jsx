import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { subscribeActiveOrders, subscribeSettings, settingsIniziali, updateSettings } from '../lib/api.js'
import { elencoNascosti, senzaNascosti, subscribeNascosti } from '../lib/ordiniNascosti.js'
import { servizioAttivo } from '../lib/limiti.js'
import { haLavoroDaFare } from '../lib/coda.js'
import { aggregateItems } from '../lib/comande.js'
import { orderDue } from '../lib/pagamento.js'
import { formatPrice } from '../lib/orderStatus.js'
import { ricordaVistaConti } from '../lib/vistaConti.js'
import { toastError } from '../lib/toast.js'
import {
  NOME_TAVOLO_MAX,
  PASSO_GRIGLIA,
  aggiungiTavolo,
  rinominaTavolo,
  salaConConti,
  spostaTavolo,
  tavoliDi,
  togliTavolo,
} from '../lib/sala.js'
import ActionSheet from './ActionSheet.jsx'
import Icona from './Icona.jsx'
import SchedeConti from './SchedeConti.jsx'
import { tr, useLingua } from '../lib/lingua.js'

// ── LA PAGINA «TAVOLI» (REQ-TAVOLI-003) ──────────────────────────────
// La sala dall'alto: ogni tavolo al suo posto, libero o occupato, con quello
// che c'è da incassare e quello che è pronto da portare. Toccandolo si apre
// un conto nuovo se è libero, i suoi conti se è occupato. Le regole stanno in
// lib/sala.js; qui si disegna.
//
// LAVORA IN LOCALE COME LA CODA: ascolta gli stessi conti, dalla stessa cache,
// e la pianta sta nelle impostazioni. Nessun gesto aspetta la rete.

const cosaCe = (o) =>
  aggregateItems(o.comande)
    .map((i) => `${i.qty}× ${i.name}`)
    .join(', ')

export default function TavoliTab({ gestore = false }) {
  useLingua()
  const navigate = useNavigate()
  const [impostazioni, setImpostazioni] = useState(settingsIniziali)
  const [ordini, setOrdini] = useState([])
  const [errore, setErrore] = useState(null)
  const [modifica, setModifica] = useState(false)
  const [apertoId, setApertoId] = useState(null)
  const [, setGiro] = useState(0)
  useEffect(() => ricordaVistaConti('tavoli'), [])
  // Finché le impostazioni non hanno risposto non si dispone niente: la
  // pianta si riscrive intera, e partire da un elenco vuoto la cancellerebbe.
  const [lette, setLette] = useState(false)
  useEffect(
    () =>
      subscribeSettings((s) => {
        setImpostazioni(s)
        setLette(true)
      }, () => {}),
    []
  )
  // Un conto appena chiuso o annullato è «nascosto» prima che il database lo
  // dica: come nella coda, il tavolo si libera nell'istante del gesto. Ma un
  // conto incassato coi drink ancora da fare resta al suo tavolo.
  useEffect(() => subscribeNascosti(() => setGiro((n) => n + 1)), [])
  const cutoffHour = impostazioni.business_day_cutoff_hour
  useEffect(
    () => subscribeActiveOrders(setOrdini, (e) => setErrore(e.message), cutoffHour != null ? { cutoffHour } : {}),
    [cutoffHour]
  )

  const tavoli = useMemo(() => tavoliDi(impostazioni), [impostazioni])
  const workflowOn = servizioAttivo(impostazioni)
  const nascosti = elencoNascosti().join('|')
  const sala = useMemo(
    () => salaConConti(tavoli, senzaNascosti(ordini, haLavoroDaFare), { workflowOn }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tavoli, ordini, workflowOn, nascosti]
  )
  const tutti = [...sala.tavoli, ...sala.fuoriPianta]
  const aperto = tutti.find((t) => t.id === apertoId) || null

  // Il conto nuovo nasce col tavolo già scritto. La sala non ha il POS: batte
  // dal menù dello staff, che il tavolo lo prende dallo stesso indirizzo.
  const nuovoConto = (t) => navigate(`${gestore ? '/pos' : '/menu'}?tavolo=${encodeURIComponent(t.nome)}`)

  if (modifica) {
    return <EditorSala tavoli={tavoli} onFine={() => setModifica(false)} />
  }

  return (
    <div className="sala-pagina">
      <div className="row between sala-testa">
        <SchedeConti attiva="tavoli" impostazioni={impostazioni} />
        <span className="muted small">
          {tr('occupati {n} su {tot}', { n: sala.tavoli.filter((t) => t.occupato).length, tot: sala.tavoli.length })}
        </span>
        {gestore && (
          <button type="button" className="btn ghost small" disabled={!lette} onClick={() => setModifica(true)}>
            <Icona nome="modifica" gruppo="tasti" /> {tr('Disponi i tavoli')}
          </button>
        )}
      </div>
      {errore && <div className="banner">{tr('Errore: {e}', { e: errore })}</div>}

      {sala.tavoli.length === 0 ? (
        <div className="empty">
          {gestore
            ? tr('Nessun tavolo in pianta. Con «Disponi i tavoli» si aggiungono e si mettono al loro posto.')
            : tr('Nessun tavolo in pianta. Li dispone chi gestisce il locale.')}
        </div>
      ) : (
        <div className="sala-scorri">
          <div className="sala-pianta">
            {sala.tavoli.map((t) => (
              <Tavolo
                key={t.id}
                tavolo={t}
                workflowOn={workflowOn}
                onClick={() => (t.occupato ? setApertoId(t.id) : nuovoConto(t))}
              />
            ))}
          </div>
        </div>
      )}

      {sala.fuoriPianta.length > 0 && (
        <>
          <h4 style={{ margin: '14px 0 6px' }}>{tr('Tavoli non in pianta')}</h4>
          <div className="chips-row">
            {sala.fuoriPianta.map((t) => (
              <button key={t.id} type="button" className="chip" onClick={() => setApertoId(t.id)}>
                {t.nome} · {formatPrice(t.dovuto)}
              </button>
            ))}
          </div>
        </>
      )}

      <ActionSheet
        open={!!aperto?.occupato}
        onClose={() => setApertoId(null)}
        titolo={tr('Tavolo {t}', { t: aperto?.nome ?? '' })}
        voci={
          aperto
            ? [
                ...aperto.conti.map((o) => ({
                  id: o.id,
                  icon: 'coda',
                  label: [`#${o.daily_number ?? '—'}`, o.customer_name, formatPrice(orderDue(o))].filter(Boolean).join(' · '),
                  hint: cosaCe(o),
                  onClick: () => navigate(`/ordine/${o.id}`),
                })),
                {
                  id: 'nuovo',
                  icon: 'nuovo-ordine',
                  label: tr('Nuovo conto a questo tavolo'),
                  onClick: () => nuovoConto(aperto),
                },
              ]
            : []
        }
      />
    </div>
  )
}

function Tavolo({ tavolo: t, workflowOn, onClick }) {
  const pronte = workflowOn && t.pronte > 0
  const passo =
    !workflowOn || !t.occupato
      ? null
      : pronte
        ? tr('pronte: {n}', { n: t.pronte })
        : t.daFare > 0
          ? tr('da fare: {n}', { n: t.daFare })
          : null
  // Il colore da solo non basta a chi non lo vede o non lo distingue.
  const etichetta = [
    tr('Tavolo {t}', { t: t.nome }),
    t.occupato ? tr('Occupato') : tr('Libero'),
    t.occupato && formatPrice(t.dovuto),
    passo,
  ]
  return (
    <button
      type="button"
      className={`sala-tavolo${t.occupato ? ' occupato' : ''}${pronte ? ' pronto' : ''}`}
      style={{ left: `${t.x}%`, top: `${t.y}%` }}
      aria-label={etichetta.filter(Boolean).join(', ')}
      onClick={onClick}
    >
      <strong>{t.nome}</strong>
      <span>{t.occupato ? formatPrice(t.dovuto) : tr('Libero')}</span>
      {passo && <span className="sala-passo">{passo}</span>}
    </button>
  )
}

// ── DISPORRE I TAVOLI ────────────────────────────────────────────────
// Si trascina, o si sposta con le frecce della tastiera. Ogni gesto si salva
// da sé, in sottofondo: `locali` è quello che si vede, e non aspetta che la
// scrittura torni.
function EditorSala({ tavoli, onFine }) {
  const [locali, setLocali] = useState(tavoli)
  const [sceltoId, setSceltoId] = useState(null)
  const [nome, setNome] = useState('')
  const [avviso, setAvviso] = useState(null)
  const pianta = useRef(null)
  const preso = useRef(null)
  const ultimi = useRef(locali)
  // Un altro terminale ha spostato qualcosa: si riparte da lì, se no il
  // prossimo gesto qui cancellerebbe il suo. Non mentre si trascina.
  useEffect(() => {
    if (preso.current) return
    ultimi.current = tavoli
    setLocali(tavoli)
  }, [tavoli])
  const scelto = locali.find((t) => t.id === sceltoId) || null

  const mostra = (nuovi) => {
    ultimi.current = nuovi
    setLocali(nuovi)
  }
  const salva = (nuovi) => {
    mostra(nuovi)
    updateSettings({ sala_tavoli: nuovi }).catch((e) => toastError(tr('Pianta non salvata: {e}', { e: e.message })))
  }
  const scegli = (t) => {
    setSceltoId(t.id)
    setNome(t.nome)
    setAvviso(null)
  }

  const muovi = (e) => {
    const p = preso.current
    const r = pianta.current?.getBoundingClientRect()
    if (!p || !r?.width) return
    // Dal punto in cui si è preso, non dal centro: se no il tavolo salta
    // sotto il dito al primo movimento.
    const x = p.x + ((e.clientX - p.daX) / r.width) * 100
    const y = p.y + ((e.clientY - p.daY) / r.height) * 100
    p.mosso = true
    mostra(spostaTavolo(ultimi.current, p.id, x, y))
  }
  const lascia = () => {
    const mosso = preso.current?.mosso
    preso.current = null
    if (mosso) salva(ultimi.current)
  }
  const FRECCE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const conFrecce = (e, t) => {
    const verso = FRECCE[e.key]
    if (!verso) return
    e.preventDefault()
    salva(spostaTavolo(ultimi.current, t.id, t.x + verso[0] * PASSO_GRIGLIA, t.y + verso[1] * PASSO_GRIGLIA))
  }

  const aggiungi = () => {
    const nuovi = aggiungiTavolo(ultimi.current, `tv-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`)
    salva(nuovi)
    scegli(nuovi.at(-1))
  }
  const rinomina = (e) => {
    e?.preventDefault()
    if (!scelto || nome === scelto.nome) return
    const nuovi = rinominaTavolo(ultimi.current, scelto.id, nome)
    if (!nuovi) return setAvviso(tr('Serve un nome che nessun altro tavolo usa.'))
    setAvviso(null)
    salva(nuovi)
  }

  return (
    <div className="sala-pagina">
      <div className="row between sala-testa">
        <strong>{tr('Disponi i tavoli')}</strong>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn ghost small" onClick={aggiungi}>
            <Icona nome="aggiungi" gruppo="tasti" /> {tr('Tavolo')}
          </button>
          <button type="button" className="btn small" onClick={onFine}>{tr('Fine')}</button>
        </div>
      </div>
      <p className="muted small" style={{ margin: '0 0 8px' }}>
        {tr('I tavoli si trascinano al loro posto. Toccandone uno si cambia il nome o si toglie. Le modifiche si salvano da sole.')}
      </p>
      {scelto && (
        <form className="row sala-scelto" onSubmit={rinomina}>
          <label htmlFor="sala-nome">{tr('Nome del tavolo')}</label>
          <input
            id="sala-nome"
            value={nome}
            maxLength={NOME_TAVOLO_MAX}
            onChange={(e) => setNome(e.target.value)}
            onBlur={() => rinomina()}
          />
          <button
            type="button"
            className="btn ghost small"
            // Prima del `blur` del campo, che proverebbe a rinominarlo.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              salva(togliTavolo(ultimi.current, scelto.id))
              setSceltoId(null)
            }}
          >
            <Icona nome="elimina" gruppo="tasti" /> {tr('Togli')}
          </button>
        </form>
      )}
      {avviso && <div className="banner" role="alert">{avviso}</div>}
      <div className="sala-scorri">
        <div className="sala-pianta in-modifica" ref={pianta}>
          {locali.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`sala-tavolo${t.id === sceltoId ? ' scelto' : ''}`}
              style={{ left: `${t.x}%`, top: `${t.y}%` }}
              aria-pressed={t.id === sceltoId}
              onClick={() => scegli(t)}
              onKeyDown={(e) => conFrecce(e, t)}
              onPointerDown={(e) => {
                preso.current = { id: t.id, x: t.x, y: t.y, daX: e.clientX, daY: e.clientY, mosso: false }
                e.currentTarget.setPointerCapture?.(e.pointerId)
              }}
              onPointerMove={muovi}
              onPointerUp={lascia}
              onPointerCancel={lascia}
            >
              <strong>{t.nome}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
