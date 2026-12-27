import { Link } from 'react-router-dom'
import { voceVisibile } from '../lib/licenza.js'
import { tr } from '../lib/lingua.js'

// «2 TAB SEPARATI OVVERO ORDINI E TAVOLI» (Flavio, 04/12/2026): gli stessi due
// conti guardati in due modi, a un tocco l'uno dall'altro senza passare dal
// menu. Dove il locale non ha la pagina dei tavoli non c'è niente da
// scegliere, e resta `altrimenti`.
export default function SchedeConti({ attiva, impostazioni, altrimenti = null }) {
  if (!voceVisibile(impostazioni, 'tavoli')) return altrimenti
  const voci = [
    ['coda', '/bar', tr('Ordini')],
    ['tavoli', '/bar?tab=tavoli', tr('Tavoli')],
  ]
  return (
    <nav className="schede-conti" aria-label={tr('Ordini e tavoli')}>
      {voci.map(([id, dove, nome]) => (
        <Link key={id} to={dove} className={attiva === id ? 'attiva' : ''} aria-current={attiva === id ? 'page' : undefined}>
          {nome}
        </Link>
      ))}
    </nav>
  )
}
