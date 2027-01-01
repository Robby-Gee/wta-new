import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getPlayerCost, scorePlayer2027 } from '../lib/scoring'
import { computeCutoffs } from '../lib/cutoffs'

test('costs follow the ranking table in the handoff', () => {
  const table: [number, number][] = [[1, 13], [2, 12], [3, 11], [4, 11], [5, 10], [6, 9], [7, 8], [8, 8], [9, 7], [10, 7], [11, 6], [15, 6], [16, 5], [20, 5], [21, 4], [25, 4]]
  for (const [rank, cost] of table) assert.equal(getPlayerCost(rank), cost, `rank ${rank}`)
  assert.equal(getPlayerCost(50, true), 3)
})

test('handoff scoring test cases', () => {
  const cases: [Parameters<typeof scorePlayer2027>[0], number, string, number][] = [
    ['GRAND_SLAM', 7, 'W', 33], ['GRAND_SLAM', 6, 'F', 24], ['GRAND_SLAM', 5, 'SF', 18], ['GRAND_SLAM', 4, 'QF', 12],
    ['WTA_1000', 6, 'W', 26], ['WTA_500', 4, 'W', 16], ['WTA_500', 5, 'W', 19], ['WTA_500', 0, 'R2', 0], ['WTA_FINALS', 5, 'W', 27],
  ]
  for (const [level, wins, stage, pts] of cases) assert.equal(scorePlayer2027(level, wins, stage), pts)
})

test('Brisbane 2027 cutoffs: Sat 2 Jan 14:00 and Sun 3 Jan 14:00 UK', () => {
  const c = computeCutoffs('2027-01-03', 'Australia/Brisbane')
  assert.equal(c.mainPicksCloseAt.toISOString(), '2027-01-02T14:00:00.000Z')
  assert.equal(c.qualifierPicksCloseAt.toISOString(), '2027-01-03T14:00:00.000Z')
})

test('cutoffs follow summer time (Wimbledon: 00:00 BST = 23:00 UTC)', () => {
  assert.equal(computeCutoffs('2027-06-28', 'Europe/London').mainPicksCloseAt.toISOString(), '2027-06-27T23:00:00.000Z')
})
