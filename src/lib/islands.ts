export const ISLAND_THRESHOLDS = [
  { index: 1, village: 0, resistance: 0, recommendedResistance: 1 },
  { index: 2, village: 3, resistance: 3, recommendedResistance: 4 },
  { index: 3, village: 5, resistance: 6, recommendedResistance: 8 },
  { index: 4, village: 7, resistance: 11, recommendedResistance: 14 },
  { index: 5, village: 10, resistance: 18, recommendedResistance: 19 },
  { index: 6, village: 12, resistance: 26, recommendedResistance: 27 },
] as const

export function calculateIslandReach(village: number, resistance: number) {
  const next = ISLAND_THRESHOLDS.find((level) => level.index > 1 && (village < level.village || resistance < level.resistance))
  return {
    index: next ? next.index - 1 : ISLAND_THRESHOLDS.length,
    next: next ? {
      index: next.index,
      villageNeeded: Math.max(0, next.village - village),
      resistanceNeeded: Math.max(0, next.resistance - resistance),
    } : null,
  }
}
