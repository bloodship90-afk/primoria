import { expect, it } from 'vitest'
import { groupMembersByArchipelago, highestArchipelago } from '../src/lib/islands'
import {
  applyChange, filterMembers, newProfile, validateNickname,
  type Member,
} from '../src/lib/model'
import { applyResourceDelivery, formatResourceLevel, readResourceLevel, resourceDayStart, validateResource, type ResourceRequest } from '../src/lib/resources'
import { EMPTY_SKILLS, readSkills, SKILL_IDS, specialtyError, summarizeSkills, summarizeTribeSkills } from '../src/lib/skills'

it('requires both levels at every instability threshold and caps the sheet at index six', () => {
  expect(highestArchipelago(0, 0)).toBe(1)
  for (const [index, village, resistance] of [[2, 3, 3], [3, 5, 6], [4, 7, 11], [5, 10, 18], [6, 12, 26]]) {
    expect(highestArchipelago(village, resistance)).toBe(index)
    expect(highestArchipelago(village - 1, resistance)).toBe(index - 1)
    expect(highestArchipelago(village, resistance - 1)).toBe(index - 1)
  }
  expect(highestArchipelago(25, 100)).toBe(6)
})

it('distinguishes missing progress from zero and ranks a member once for each selected region', () => {
  const member = { uid: 'a', nickname: '기록자', villageLevel: 12, resistances: { heat: 6, cold: 26 } }
  const noVillage = { uid: 'b', nickname: '새싹', resistances: { heat: 26 } }
  const zero = { uid: 'c', nickname: '개척자', villageLevel: 0, resistances: { heat: 0 } }
  const profiles = [member, noVillage, zero]
  expect(groupMembersByArchipelago(profiles, 'heat')).toEqual({
    groups: [[zero], [], [member], [], [], []], missing: [noVillage],
  })
  expect(groupMembersByArchipelago(profiles, 'cold')).toEqual({
    groups: [[], [], [], [], [], [member]], missing: [zero, noVillage],
  })
})

it('trims nicknames, rejects blank or long names and permits 24 Korean characters', () => {
  expect(validateNickname('  들판  ')).toEqual({ nickname: '들판' })
  expect(validateNickname(' \t ').error).toBeTruthy()
  expect(validateNickname('솔'.repeat(24)).error).toBeUndefined()
  expect(validateNickname('🌿'.repeat(24)).error).toBeUndefined()
  expect(validateNickname('솔'.repeat(25)).error).toBeTruthy()
})

it('starts legacy profiles at zero and computes growth against 720 across all 12 skills', () => {
  const legacy = newProfile('길잡이')
  expect(legacy.skills).toBeUndefined()
  expect(summarizeSkills(readSkills(undefined))).toEqual({ maxCount: 0, average: 0, percent: 0 })
  let profile = applyChange(legacy, { type: 'skill-level', skillId: 'cooking', level: 60 })
  profile = applyChange(profile, { type: 'skill-level', skillId: 'defense', level: 30 })
  profile = applyChange(profile, { type: 'skill-specialties', mainSkillId: 'farming', secondarySkillIds: ['cooking'] })
  expect(profile.skills?.levels.farming).toBe(0)
  expect(summarizeSkills(profile.skills!)).toEqual({ maxCount: 1, average: 7.5, percent: 12.5 })
  const maxed = readSkills({ levels: Object.fromEntries(SKILL_IDS.map((id) => [id, 60])) })
  expect(summarizeSkills(maxed)).toEqual({ maxCount: 12, average: 60, percent: 100 })
})

it('rejects invalid skill steps and incomplete, duplicate or overlapping specialties', () => {
  const profile = newProfile('바위')
  for (const level of [-5, 1, 5.5, 65]) {
    expect(() => applyChange(profile, { type: 'skill-level', skillId: 'melee', level })).toThrow()
  }
  expect(specialtyError(null, ['melee'])).toBeTruthy()
  for (const secondary of [[], ['farming', 'melee', 'defense'], ['melee', 'melee'], ['cooking'], ['missing']]) {
    expect(specialtyError('cooking', secondary)).toBeTruthy()
  }
  expect(specialtyError('cooking', ['melee', 'farming'])).toBeNull()
  expect(readSkills({ levels: { cooking: '60', melee: 58 }, mainSkillId: 'unknown' })).toEqual(EMPTY_SKILLS)
  const research = readSkills({ levels: { melee: 59 } })
  expect(research.levels.melee).toBe(59)
  expect(summarizeSkills(research).maxCount).toBe(0)
})

it('combines skill, role, minimum and MAX filters with nickname, and counts unique members', () => {
  const a: Member = { ...newProfile('여울'), uid: 'a',
    skills: readSkills({ levels: { cooking: 60 }, mainSkillId: 'archery', secondarySkillIds: ['cooking'] }) }
  const b: Member = { ...newProfile('여울길'), uid: 'b',
    skills: readSkills({ levels: { cooking: 35 }, mainSkillId: 'cooking', secondarySkillIds: ['archery'] }) }
  const c: Member = { ...newProfile('솔'), uid: 'c' }
  const members = [a, b, c]
  expect(filterMembers(members, '여울', { id: 'cooking', role: 'secondary', minimum: 50, max: 'max' }))
    .toEqual([a])
  expect(filterMembers(members, '', { id: 'cooking', role: 'main', minimum: 35, max: 'below-max' })).toEqual([b])
  expect(filterMembers(members, '', { id: 'archery', role: 'main', minimum: 0, max: '' })).toEqual([a])
  expect(filterMembers(members, '', { id: 'cooking', role: 'unassigned', minimum: 0, max: 'below-max' }))
    .toEqual([c])
  expect(filterMembers(members, '', { id: 'cooking', role: 'not-main', minimum: 0, max: '' })).toEqual([a, c])
  expect(filterMembers(members, '', { id: 'cooking', role: 'not-secondary', minimum: 0, max: '' })).toEqual([b, c])
  expect(summarizeTribeSkills([...members, a]).find(({ id }) => id === 'cooking'))
    .toEqual({ id: 'cooking', main: 1, secondary: 1, max: 1 })
})

it('uses Seoul midnight for the daily resource list', () => {
  expect(resourceDayStart(Date.parse('2026-11-30T14:59:59.999Z'))).toBe(Date.parse('2026-11-29T15:00:00Z'))
  expect(resourceDayStart(Date.parse('2026-11-30T15:00:00.000Z'))).toBe(Date.parse('2026-11-30T15:00:00Z'))
})

it('accepts an optional name and rejects invalid quantities, levels and status transitions', () => {
  const draft = { name: '  목재  ', category: '  통나무  ', quantity: 20, requester: '  우나  ', minLevel: 60 }
  expect(validateResource(draft)).toEqual({ name: '목재', category: '통나무', quantity: 20, requester: '우나', minLevel: 60 })
  expect(validateResource({ ...draft, name: '  ' }).name).toBe('')
  expect(() => validateResource({ ...draft, category: '  ' })).toThrow('자원 종류')
  for (const minLevel of [5, 40, 46, 55.5, 65]) {
    expect(() => validateResource({ ...draft, minLevel })).toThrow('희망 레벨')
  }
  for (const quantity of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
    expect(() => validateResource({ ...draft, quantity })).toThrow('정수')
  }
  expect(validateResource({ ...draft, quantity: null }).quantity).toBeNull()
  const item: ResourceRequest = { ...validateResource(draft), quantity: 3, id: 'test', status: 'requested',
    createdAt: 0, deliveredQuantity: 0, deliveries: {} }
  const partial = applyResourceDelivery(item, 'a', '우나', 2)
  const complete = applyResourceDelivery({ ...item, ...partial }, 'b', '여울', 1)
  expect(partial).toMatchObject({ status: 'requested', deliveredQuantity: 2 })
  expect(complete).toMatchObject({ status: 'completed', deliveredQuantity: 3, deliveries: { a: { quantity: 2 }, b: { quantity: 1 } } })
  expect(applyResourceDelivery({ ...item, ...complete }, 'a', '우나', 4)).toMatchObject({ status: 'completed', deliveredQuantity: 7, deliveries: { a: { quantity: 6 } } })
  expect(applyResourceDelivery({ ...item, quantity: null }, 'a', '우나', 9)).toMatchObject({ status: 'requested', deliveredQuantity: 9 })
  expect(() => applyResourceDelivery({ ...item, status: 'cancelled' }, 'a', '우나', 1)).toThrow()
  expect(formatResourceLevel(readResourceLevel(undefined), true)).toBe('레벨 무관')
  expect(formatResourceLevel(45, true)).toBe('Lv.45 이상')
  expect(formatResourceLevel(60, true)).toBe('Lv.60')
})
