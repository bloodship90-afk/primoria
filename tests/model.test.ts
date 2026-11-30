import { expect, it } from 'vitest'
import {
  applyChange, filterMembers, newProfile, validateNickname,
  type Member,
} from '../src/lib/model'
import { formatResourceLevel, needsRequestStatusChange, readResourceLevel, resourceDayStart, validateResource } from '../src/lib/resources'
import { EMPTY_SKILLS, readSkills, SKILL_IDS, specialtyError, summarizeSkills, summarizeTribeSkills } from '../src/lib/skills'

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
  expect(readSkills({ levels: { cooking: '60', melee: 59 }, mainSkillId: 'unknown' })).toEqual(EMPTY_SKILLS)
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
  expect(needsRequestStatusChange('requested', 'requested', 'completed')).toBe(true)
  expect(needsRequestStatusChange('completed', 'requested', 'completed')).toBe(false)
  expect(() => needsRequestStatusChange('completed', 'requested', 'cancelled')).toThrow()
  expect(() => needsRequestStatusChange('cancelled', 'cancelled', 'completed')).toThrow()
  expect(() => needsRequestStatusChange('cancelled', 'cancelled', 'requested')).toThrow()
  expect(needsRequestStatusChange('cancelled', 'requested', 'cancelled')).toBe(false)
  expect(formatResourceLevel(readResourceLevel(undefined), true)).toBe('레벨 무관')
  expect(formatResourceLevel(45, true)).toBe('Lv.45 이상')
  expect(formatResourceLevel(60, true)).toBe('Lv.60')
})
