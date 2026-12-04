import { applySkillChange, EMPTY_SKILLS, matchesSkill, type SkillChange, type SkillFilter, type Skills } from './skills'

export const APP_NAME = 'DURANGO : PRIMORIA'
export const TRIBE_NAME = 'ILLUMINATI'
export const NICKNAME_LIMIT = 24
export const NOTICE_LIMIT = 1000
export const NOTICE_TITLE_LIMIT = 100
export const WEAPON_NAMES = {
  'one-handed-sword': '한손검',
  'one-handed-axe': '한손도끼',
  'one-handed-blunt': '한손둔기',
  'two-handed-sword': '양손검',
  'two-handed-axe': '양손도끼',
  'two-handed-blunt': '양손둔기',
  spear: '창',
  bow: '활',
  crossbow: '석궁',
} as const

export type WeaponId = keyof typeof WEAPON_NAMES

export const MAX_VILLAGE_LEVEL = 25
export const MAX_RESISTANCE_LEVEL = 100
export const RESISTANCE_NAMES = {
  heat: '더위', sun: '땡볕', cold: '추위', wind: '강풍', humidity: '습기', volcanic: '열기',
} as const
export type ResistanceId = keyof typeof RESISTANCE_NAMES
export const RESISTANCE_IDS = Object.keys(RESISTANCE_NAMES) as ResistanceId[]
type Resistances = Partial<Record<ResistanceId, number>>

export interface Profile {
  nickname: string
  skills?: Skills
  primaryWeaponId?: WeaponId | null
  villageLevel?: number
  resistances?: Resistances
}

export interface Member extends Profile {
  uid: string
}

type ProgressChange = { type: 'village-level'; level: number }
  | { type: 'resistance-level'; id: ResistanceId; level: number }

export type Change = { type: 'nickname'; nickname: string }
  | { type: 'primary-weapon'; weaponId: WeaponId | null }
  | ProgressChange
  | SkillChange

export const newProfile = (nickname: string): Profile => ({ nickname })

export interface Notice { title: string; text: string }

export function validateNotice(input: Notice): Notice {
  const title = input.title.trim()
  const text = input.text.trim()
  if (!text || Array.from(text).length > NOTICE_LIMIT) throw { code: 'invalid-notice' }
  if (/[\r\n]/.test(title) || Array.from(title).length > NOTICE_TITLE_LIMIT) throw { code: 'invalid-notice-title' }
  return { title, text }
}

export function noticeTitle(notice: Notice) {
  return notice.title || notice.text.split(/\r\n|[\r\n]/).find((line) => line.trim())?.trim() || ''
}

export function sameNotice(a: Notice | null, b: Notice | null) {
  return a?.title === b?.title && a?.text === b?.text
}

export function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && Object.hasOwn(WEAPON_NAMES, value)
}

export function assertPrimaryWeapon(value: unknown): asserts value is WeaponId | null {
  if (value !== null && !isWeaponId(value)) throw { code: 'invalid-weapon' }
}

export function isProgressLevel(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
}

export function readResistances(value: unknown): Resistances | undefined {
  if (!value || typeof value !== 'object') return undefined
  const data = value as Record<string, unknown>
  return Object.fromEntries(RESISTANCE_IDS.flatMap((id) => {
    const level = data[id]
    return isProgressLevel(level, MAX_RESISTANCE_LEVEL) ? [[id, level]] : []
  }))
}

export function assertProgressChange(change: ProgressChange) {
  if (change.type === 'village-level') {
    if (!isProgressLevel(change.level, MAX_VILLAGE_LEVEL)) throw { code: 'invalid-village-level' }
  } else if (!Object.hasOwn(RESISTANCE_NAMES, change.id) || !isProgressLevel(change.level, MAX_RESISTANCE_LEVEL)) {
    throw { code: 'invalid-resistance-level' }
  }
}

export function validateNickname(input: string): { nickname: string; error?: string } {
  const nickname = input.trim()
  if (!nickname) return { nickname, error: '게임 닉네임을 입력해 주세요.' }
  if (Array.from(nickname).length > NICKNAME_LIMIT) {
    return { nickname, error: `닉네임은 ${NICKNAME_LIMIT}자 이하로 입력해 주세요.` }
  }
  return { nickname }
}

export function applyChange(profile: Profile, change: Change): Profile {
  if (change.type === 'nickname') return { ...profile, nickname: change.nickname }
  if (change.type === 'primary-weapon') {
    assertPrimaryWeapon(change.weaponId)
    return { ...profile, primaryWeaponId: change.weaponId }
  }
  if (change.type === 'village-level' || change.type === 'resistance-level') {
    assertProgressChange(change)
    return change.type === 'village-level'
      ? { ...profile, villageLevel: change.level }
      : { ...profile, resistances: { ...profile.resistances, [change.id]: change.level } }
  }
  return { ...profile, skills: applySkillChange(profile.skills ?? EMPTY_SKILLS, change) }
}

export function filterMembers(members: readonly Member[], query: string, skill: SkillFilter) {
  const search = query.trim().toLocaleLowerCase('ko')
  return members.filter((member) => member.nickname.toLocaleLowerCase('ko').includes(search)
    && matchesSkill(member.skills ?? EMPTY_SKILLS, skill))
}
