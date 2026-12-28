// LA PAGINA «TAVOLI», DALL'EDITOR AL CONTO PAGATO (REQ-TAVOLI-003).
//
// Flavio, 04/12/2026: la sala vista dall'alto su una pagina sua, accanto agli
// ordini. Il gestore mette il tavolo, ci batte un conto e lo incassa: il
// tavolo si occupa e si libera da solo, anche con la rete staccata.
import { test, expect, entra, apriCassa, batti } from './banco.mjs'

test('si dispone un tavolo, ci si batte un conto e pagando si libera', async ({ page, context }) => {
  await entra(page, 'bartender@tana.local')
  await apriCassa(page, 0)
  await page.getByRole('link', { name: 'Tavoli', exact: true }).click()
  await page.getByRole('button', { name: /Disponi i tavoli/ }).click()
  await page.getByRole('button', { name: /Tavolo$/ }).click()
  await page.getByRole('button', { name: 'Fine', exact: true }).click()

  await page.getByRole('button', { name: 'Tavolo 1, Libero' }).click()
  await batti(page, 'Negroni')
  await expect(page.locator('.draft-line').filter({ hasText: 'Negroni' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Torna agli ordini' }).click()

  // Si torna sulla pianta, non sulla coda, e il tavolo è occupato.
  const occupato = page.getByRole('button', { name: /^Tavolo 1, Occupato, 8,00/ })
  await expect(occupato).toBeVisible()

  await context.setOffline(true)
  await occupato.click()
  await page.getByRole('dialog', { name: 'Tavolo 1' }).getByRole('button', { name: /8,00/ }).click()
  await page.getByRole('button', { name: /Pagamento · 8,00/ }).click()
  await page.getByRole('button', { name: 'Contante' }).click()
  await page.getByRole('button', { name: /Riscuotere · 8,00/ }).click()
  await expect(page.getByRole('button', { name: 'Tavolo 1, Libero' })).toBeVisible()
  await context.setOffline(false)
})
