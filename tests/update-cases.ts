import { readFileSync } from 'node:fs'
import { filenames } from '../lib/fixtures'
import type { Stay } from '../lib/updates/match'
export const harbor = readFileSync('public/rules/' + filenames.harbor, 'utf8')
export const pine = readFileSync('public/rules/' + filenames.pine, 'utf8')
export const price = harbor.replace('$18', '$25')
export const pets = pine.replace('up to', 'under').replace('$30 per stay', '$40 per stay')
export const typo = harbor.replace('Reading them', 'Raeding them')
export const ev = harbor + '\n\nElectric vehicles must use designated charging bays.'
export const today = '2026-12-20'
export const ava: Stay = {
  id: 'R109',
  property: 'harbor',
  status: 'confirmed',
  checkIn: '2026-12-24',
  checkOut: '2026-12-28',
  parkingRequired: true,
}
export const emma: Stay = { ...ava, id: 'R101', parkingRequired: false }
export const maya: Stay = { ...ava, id: 'R105', parkingRequired: undefined }
