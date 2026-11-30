export const SKILL_NAMES = {
  survival: '생존',
  gathering: '채집',
  butchery: '도축',
  processing: '가공',
  'weapon-toolcraft': '무기/도구 제작',
  tailoring: '옷 제작',
  construction: '건설',
  cooking: '요리',
  melee: '근접전',
  archery: '궁술',
  defense: '방어',
  farming: '농사',
} as const

export type SkillId = keyof typeof SKILL_NAMES
export const SKILL_IDS = Object.keys(SKILL_NAMES) as SkillId[]
export const SKILL_STEP = 5
export const MAX_LEVEL = 60
export const SKILL_LEVELS = Array.from({ length: MAX_LEVEL / SKILL_STEP + 1 }, (_, index) => index * SKILL_STEP)

export function orderedSkills(ids: readonly SkillId[]) {
  return SKILL_IDS.filter((id) => ids.includes(id))
}

export interface Skills {
  levels: Record<SkillId, number>
  mainSkillId: SkillId | null
  secondarySkillIds: SkillId[]
}

export type SkillChange =
  | { type: 'skill-level'; skillId: SkillId; level: number }
  | { type: 'skill-specialties'; mainSkillId: SkillId; secondarySkillIds: SkillId[] }

export function isSkillId(value: unknown): value is SkillId {
  return typeof value === 'string' && Object.hasOwn(SKILL_NAMES, value)
}

function isSkillLevel(value: unknown): value is number {
  return typeof value === 'number' && SKILL_LEVELS.includes(value)
}

export function specialtyError(main: unknown, secondary: unknown): string | null {
  if (!isSkillId(main)) return '주스킬을 하나 선택해 주세요.'
  if (!Array.isArray(secondary) || secondary.length < 1 || secondary.length > 2) {
    return '부스킬을 1~2개 선택해 주세요.'
  }
  if (!secondary.every((id) => isSkillId(id) && id !== main) || new Set(secondary).size !== secondary.length) {
    return '주스킬과 부스킬은 서로 다른 스킬을 선택해 주세요.'
  }
  return null
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

export function readSkills(value: unknown): Skills {
  const { levels: storedLevels, mainSkillId, secondarySkillIds } = record(value)
  const source = record(storedLevels)
  const levels = Object.fromEntries(SKILL_IDS.map((id) => {
    const level = source[id]
    return [id, isSkillLevel(level) ? level : 0]
  })) as Skills['levels']
  if (isSkillId(mainSkillId) && Array.isArray(secondarySkillIds) && !specialtyError(mainSkillId, secondarySkillIds)) {
    return { levels, mainSkillId, secondarySkillIds }
  }
  return { levels, mainSkillId: null, secondarySkillIds: [] }
}

export const EMPTY_SKILLS = readSkills(undefined)

export function assertSkillChange(change: SkillChange) {
  const valid = change.type === 'skill-level'
    ? isSkillId(change.skillId) && isSkillLevel(change.level)
    : !specialtyError(change.mainSkillId, change.secondarySkillIds)
  if (!valid) throw Object.assign(new Error('Invalid skill change'), { code: 'invalid-skill' })
}

export function applySkillChange(skills: Skills, change: SkillChange): Skills {
  assertSkillChange(change)
  return change.type === 'skill-level'
    ? { ...skills, levels: { ...skills.levels, [change.skillId]: change.level } }
    : { ...skills, mainSkillId: change.mainSkillId, secondarySkillIds: [...change.secondarySkillIds] }
}

export function summarizeSkills(skills: Skills) {
  const levels = SKILL_IDS.map((id) => skills.levels[id])
  const total = levels.reduce((sum, level) => sum + level, 0)
  return {
    maxCount: levels.filter((level) => level === MAX_LEVEL).length,
    average: total / SKILL_IDS.length,
    percent: (total / (MAX_LEVEL * SKILL_IDS.length)) * 100,
  }
}

export interface SkillFilter {
  id: SkillId | ''
  role: string
  minimum: number
  max: string
}

export function matchesSkill(skills: Skills, filter: SkillFilter): boolean {
  const { id } = filter
  if (!id) return true
  const isMain = skills.mainSkillId === id
  const isSecondary = skills.secondarySkillIds.includes(id)
  const { role } = filter
  if ((role === 'main' && !isMain) || (role === 'not-main' && isMain)
    || (role === 'secondary' && !isSecondary) || (role === 'not-secondary' && isSecondary)
    || (role === 'unassigned' && (isMain || isSecondary))) return false
  const level = skills.levels[id]
  return level >= filter.minimum
    && (filter.max !== 'max' || level === MAX_LEVEL)
    && (filter.max !== 'below-max' || level < MAX_LEVEL)
}

export function summarizeTribeSkills(members: readonly { uid: string; skills?: Skills }[]) {
  const profiles = [...new Map(members.map(({ uid, skills }) => [uid, skills ?? EMPTY_SKILLS])).values()]
  return SKILL_IDS.map((id) => ({
    id,
    main: profiles.filter((skills) => skills.mainSkillId === id).length,
    secondary: profiles.filter((skills) => skills.secondarySkillIds.includes(id)).length,
    max: profiles.filter((skills) => skills.levels[id] === MAX_LEVEL).length,
  }))
}
