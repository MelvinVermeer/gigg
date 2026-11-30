import { expect, test } from '@playwright/test'
import { asMember, asReader } from './helpers'

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

test('a holiday in settings warns whoever plans an event on those days', async ({ browser }) => {
  // Far out and unique-ish, so other tests' events and holidays don't get in the way.
  const offset = 400 + (Date.now() % 200)
  const reader = await (await browser.newContext(asReader)).newPage()
  await reader.goto('/demo-band/settings')
  await reader.getByLabel('From', { exact: true }).fill(inDays(offset))
  await reader.getByLabel('To', { exact: true }).fill(inDays(offset + 6))
  await reader.getByLabel('Note (optional)').fill('Spain')
  await reader.getByRole('button', { name: 'Add', exact: true }).click()
  const holidays = reader.getByRole('list', { name: 'Holidays' })
  await expect(holidays).toContainText('Spain')

  const member = await (await browser.newContext(asMember)).newPage()
  await member.goto('/demo-band/events/new')
  await member.getByLabel('Title').fill(`Holiday check ${Date.now()}`)
  await member.getByLabel('Date').fill(inDays(offset + 3))
  await member.getByRole('button', { name: 'Select' }).click()
  const dialog = member.getByRole('dialog', { name: 'Participants' })
  await expect(dialog.getByText('On holiday')).toBeVisible()
  await dialog.getByRole('checkbox', { name: /Dev Reader/ }).check()
  await dialog.getByRole('button', { name: 'Done' }).click()
  // Only that they're away: the note stays private.
  await expect(member.getByText('Heads up: Dev Reader is on holiday on this date.')).toBeVisible()
  await expect(member.getByText('Spain')).toHaveCount(0)
  // The day after the holiday: no warning.
  await member.getByLabel('Date').fill(inDays(offset + 7))
  await expect(member.getByText(/is on holiday/)).toHaveCount(0)

  await holidays.getByRole('listitem').filter({ hasText: 'Spain' }).first().getByRole('button', { name: /Delete holiday/ }).click()
  await expect(reader.getByText('Spain')).toHaveCount(0)
})
