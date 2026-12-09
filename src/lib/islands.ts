import type { Member, ResistanceId } from './model'

export const ISLAND_THRESHOLDS = [
  { index: 1, village: 0, resistance: 0, recommendedResistance: 1 },
  { index: 2, village: 3, resistance: 3, recommendedResistance: 4 },
  { index: 3, village: 5, resistance: 6, recommendedResistance: 8 },
  { index: 4, village: 7, resistance: 11, recommendedResistance: 14 },
  { index: 5, village: 10, resistance: 18, recommendedResistance: 19 },
  { index: 6, village: 12, resistance: 26, recommendedResistance: 27 },
] as const

export function highestArchipelago(village: number, resistance: number) {
  const next = ISLAND_THRESHOLDS.find((level) => level.index > 1 && (village < level.village || resistance < level.resistance))
  return next ? next.index - 1 : ISLAND_THRESHOLDS.length
}

export function groupMembersByArchipelago(members: readonly Member[], region: ResistanceId) {
  const groups = ISLAND_THRESHOLDS.map((): Member[] => [])
  const missing: Member[] = []
  for (const member of members) {
    const village = member.villageLevel
    const resistance = member.resistances?.[region]
    if (village == null || resistance == null) {
      missing.push(member)
    } else {
      const rank = highestArchipelago(village, resistance)
      groups[rank - 1].push(member)
    }
  }
  for (const group of [...groups, missing]) group.sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'))
  return { groups, missing }
}
