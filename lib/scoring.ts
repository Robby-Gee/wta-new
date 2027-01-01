// Player cost based on WTA ranking
export function getPlayerCost(wtaRanking: number, isQualifier: boolean = false): number {
  // Qualifiers have a fixed cost of 3
  if (isQualifier) return 3

  // Main draw costs by ranking
  if (wtaRanking === 1) return 13
  if (wtaRanking === 2) return 12
  if (wtaRanking === 3) return 11
  if (wtaRanking === 4) return 11
  if (wtaRanking === 5) return 10
  if (wtaRanking === 6) return 9
  if (wtaRanking === 7) return 8
  if (wtaRanking === 8) return 8
  if (wtaRanking === 9) return 7
  if (wtaRanking === 10) return 7
  if (wtaRanking <= 15) return 6
  if (wtaRanking <= 20) return 5
  if (wtaRanking <= 25) return 4
  if (wtaRanking <= 32) return 3
  if (wtaRanking <= 75) return 2
  return 1 // 76+
}

// Points awarded per round won
export const ROUND_POINTS: Record<string, number> = {
  R1: 0,   // R1 win
  R2: 3,   // R2 win
  R3: 6,   // R3 win
  R4: 8,   // R4 win (Grand Slams + Indian Wells only)
  QF: 10,  // Quarterfinal win
  SF: 14,  // Semifinal win
  F: 18,   // Final (runner-up)
  W: 24,   // Tournament win (champion)
}

// WTA Finals: 3 pts per round-robin win (one RR row per win),
// plus the usual stage points for how far the player gets
export const FINALS_ROUND_POINTS: Record<string, number> = {
  RR: 3,   // Each round-robin win
  SF: 14,  // Reached semis (lost SF)
  F: 18,   // Final (runner-up)
  W: 24,   // Tournament win (champion)
}

// Round points table for a tournament level
export function getRoundPointsTable(level: string): Record<string, number> {
  return level === 'WTA_FINALS' ? FINALS_ROUND_POINTS : ROUND_POINTS
}

// 2026 name for the legacy table (kept so the 2026 season displays as it was scored)
export const LEGACY_ROUND_POINTS_2026 = ROUND_POINTS

// ---- 2027 scoring (scoringVersion 2) ----
// 3 points per main-draw match won, plus ONE bonus for the furthest stage reached (bonuses don't stack).
export const POINTS_PER_WIN = 3
export const STAGE_BONUS = {
  WTA_500: { SF: 1, F: 2, W: 4 },
  WTA_1000: { SF: 2, F: 4, W: 8 },
  GRAND_SLAM: { SF: 3, F: 6, W: 12 },
  WTA_FINALS: { SF: 3, F: 6, W: 12 },
} as const

// furthest: the stage she reached (R1..R4, QF, SF, F = runner-up, W = title, RR = Finals group)
export function scorePlayer2027(level: keyof typeof STAGE_BONUS, wins: number, furthest: string): number {
  const bonuses = STAGE_BONUS[level] as Record<string, number>
  return wins * POINTS_PER_WIN + (bonuses[furthest] ?? 0)
}

// Points added to budget when tournament starts
export const TOURNAMENT_ALLOWANCE = {
  WTA_500: 8,
  WTA_1000: 10,
  GRAND_SLAM: 12,
  WTA_FINALS: 12,
} as const

// Required number of picks per tournament type
export const REQUIRED_PICKS = {
  WTA_500: { mainDraw: 1, qualifier: 1 },
  WTA_1000: { mainDraw: 2, qualifier: 1 },
  GRAND_SLAM: { mainDraw: 2, qualifier: 1 },
  WTA_FINALS: { mainDraw: 2, qualifier: 0 }, // Two unique picks, no qualifier
} as const

// Starting budget for all players
export const STARTING_BUDGET = 50

// Fixed cost for qualifier picks
export const QUALIFIER_COST = 3

// Calculate total points earned from picks
export function calculatePointsEarned(picks: { pointsEarned: number }[]): number {
  return picks.reduce((sum, p) => sum + p.pointsEarned, 0)
}

// Calculate total points spent on player costs (locked in at pick time)
export function calculatePointsSpent(picks: { costPaid: number }[]): number {
  return picks.reduce((sum, p) => sum + p.costPaid, 0)
}

// Calculate tournament allowances received (only for started tournaments)
export function calculateAllowancesReceived(
  tournaments: { status: string; pointsAllowance: number }[]
): number {
  return tournaments
    .filter(t => t.status !== 'UPCOMING')
    .reduce((sum, t) => sum + t.pointsAllowance, 0)
}

// Calculate current budget
export function calculateBudget(
  tournaments: { status: string; pointsAllowance: number }[],
  picks: { pointsEarned: number; costPaid: number }[]
): number {
  const allowancesReceived = calculateAllowancesReceived(tournaments)
  const pointsEarned = calculatePointsEarned(picks)
  const pointsSpent = calculatePointsSpent(picks)

  return STARTING_BUDGET + allowancesReceived + pointsEarned - pointsSpent
}

// Get points for a specific round
export function getPointsForRound(round: string, level: string = ''): number {
  return getRoundPointsTable(level)[round] ?? 0
}

// Calculate cumulative points for a player's tournament run
export function calculateTournamentPoints(roundsWon: string[]): number {
  return roundsWon.reduce((total, round) => total + getPointsForRound(round), 0)
}
