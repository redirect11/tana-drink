// UN DRINK RIORDINATO DOPO UN PAGAMENTO PARZIALE SI PUÒ FAR PAGARE (BUG-177).
//
// Flavio, 04/12/2026: «vengono pagati due Negroni… gliene metto un altro, e
// nella colonna di sinistra il Negroni non mi appare». Succede coi drink
// modificati (qui, con una nota), che sul conto restano righe separate.
import { test, expect, entra, apriCassa, nuovoOrdine, batti } from './banco.mjs'

const righe = (page, drink) => page.locator('.draft-line').filter({ hasText: drink })

async function battiConNota(page, drink, nota, quante) {
  await batti(page, drink)
  await expect(righe(page, drink)).toHaveCount(quante)
  // L'ultima battuta è quella ancora senza nota.
  await righe(page, drink).filter({ hasNotText: nota }).first().getByText(drink).click()
  await page.locator('#cd-note').fill(nota)
  await page.locator('form:has(#cd-note) button[type=submit]').click()
  await expect(righe(page, drink).filter({ hasText: nota })).toHaveCount(quante)
}

test('pagati due Negroni con la nota, il terzo compare nel pagamento', async ({ page }) => {
  await entra(page, 'bartender@tana.local')
  await apriCassa(page, 0)
  await nuovoOrdine(page)
  await batti(page, 'Mojito')
  await battiConNota(page, 'Negroni', 'poco ghiaccio', 1)
  await battiConNota(page, 'Negroni', 'poco ghiaccio', 2)

  await page.getByRole('button', { name: /Pagamento · / }).click()
  const pagamento = page.getByRole('dialog', { name: 'Pagamento' })
  const voci = pagamento.locator('.payscreen-voce').filter({ hasText: 'Negroni' })
  await expect(voci).toHaveCount(2)
  await voci.nth(0).click()
  await voci.nth(1).click()
  await pagamento.getByRole('button', { name: /^Riscuotere · / }).click()
  await expect(voci).toHaveCount(0)
  await pagamento.getByRole('button', { name: '✕ Chiudi' }).click()

  await batti(page, 'Negroni')
  await page.getByRole('button', { name: /Pagamento · / }).click()
  await expect(voci).toHaveCount(1)
})
