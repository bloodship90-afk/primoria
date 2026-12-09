import { readFileSync } from 'node:fs'
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestContext, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, Transaction, updateDoc, type Firestore,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { activeCraftCategories, craftCategoryId, PROCESSING_SKILL, PROCESSED_GOODS, WEAPON_TOOL_SKILL, type CraftCategory, type CraftRequest } from '../src/lib/craft'
import { firestoreStore } from '../src/lib/firebase'
import { newProfile, noticeTitle, type Member, type Notice } from '../src/lib/model'
import { RESOURCE_CATEGORIES, RESOURCE_DAY_MS, resourceCategoryId, resourceDayStart, type ResourceOption, type ResourceRequest } from '../src/lib/resources'
import { EMPTY_SKILLS, SKILL_IDS } from '../src/lib/skills'
import type { AccessRole } from '../src/lib/store'

let environment: RulesTestEnvironment
const member = (db: Firestore, uid: string) => doc(db, 'members', uid)
const admin = (db: Firestore, uid: string) => doc(db, 'admins', uid)
const request = (db: Firestore, id: string) => doc(db, 'resourceRequests', id)
const notice = (db: Firestore) => doc(db, 'announcements', 'current')
const legacyFields = {
  selectedCareerIds: ['sample-craft'],
  progressByCareer: { 'sample-craft': { 'set-goal': true } },
}
const valid = (nickname = '솔잎') => ({
  ...newProfile(nickname), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
})
function emulatorDb(context: RulesTestContext): Firestore {
  // The rules SDK configures the emulator and mock credentials on its compat instance's delegate.
  const { _delegate: db } = context.firestore() as unknown as { _delegate: Firestore }
  const { settings } = db.toJSON() as { settings?: { host?: string } }
  if (settings?.host !== process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Firestore test client is not connected to the local emulator')
  }
  return db
}
const dbFor = (uid: string) => emulatorDb(environment.authenticatedContext(uid))

async function expectRole(db: Firestore, uid: string, role: AccessRole) {
  let received: AccessRole | undefined
  const stop = firestoreStore(db).watchRole(uid, (value) => { received = value }, (error) => { throw error })
  try { await vi.waitFor(() => expect(received).toBe(role)) } finally { stop() }
}

beforeAll(async () => {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
    throw new Error('Run these tests through npm run test:rules')
  }
  environment = await initializeTestEnvironment({
    projectId: 'demo-durango-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  })
}, 30_000)
beforeEach(async () => {
  await environment.clearFirestore()
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = emulatorDb(context)
    await Promise.all([
      setDoc(member(db, 'b'), { ...valid('여울'), ...legacyFields }),
      setDoc(admin(db, 'owner'), { uid: 'operator' }),
      setDoc(admin(db, 'legacy-admin'), { active: true }),
    ])
  })
})
afterAll(async () => { await environment?.cleanup() })

it('blocks unauthenticated reads, queries, writes and deletes and rejects unrelated paths', async () => {
  const guest = emulatorDb(environment.unauthenticatedContext())
  await assertFails(getDoc(member(guest, 'b')))
  await assertFails(getDocs(collection(guest, 'members')))
  await assertFails(setDoc(member(guest, 'visitor'), valid()))
  await assertFails(updateDoc(member(guest, 'b'), { nickname: '수정', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(member(guest, 'b')))
  await assertFails(getDoc(admin(guest, 'owner')))
  const other = doc(dbFor('a'), 'other', 'a')
  await assertFails(getDoc(other))
  await assertFails(setDoc(other, { value: true }))
})

it('lets signed-in users read all profiles and create or edit their own UID only', async () => {
  const a = dbFor('a')
  expect((await assertSucceeds(getDoc(member(a, 'b')))).data()?.nickname).toBe('여울')
  await assertSucceeds(getDocs(collection(a, 'members')))
  await assertSucceeds(setDoc(member(a, 'a'), valid('풀'.repeat(24))))
  await assertSucceeds(updateDoc(member(a, 'a'), { nickname: '새 이름', updatedAt: serverTimestamp() }))
  await assertFails(setDoc(member(a, 'new'), valid()))
  await assertFails(updateDoc(member(a, 'b'), { nickname: '수정', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(member(a, 'b')))
  await assertFails(deleteDoc(member(a, 'a')))
})

it('prevents anyone in the client from granting or modifying administrator access', async () => {
  const a = dbFor('a')
  const operator = dbFor('operator')
  expect((await assertSucceeds(getDoc(admin(operator, 'owner')))).data()?.uid).toBe('operator')
  await assertFails(getDoc(admin(a, 'legacy-admin')))
  await assertFails(getDocs(collection(a, 'admins')))
  await assertFails(getDocs(collection(operator, 'admins')))
  await assertFails(setDoc(admin(a, 'a'), { active: true }))
  await assertFails(setDoc(admin(a, 'owner'), { uid: 'a' }))
  await assertFails(updateDoc(admin(operator, 'owner'), { uid: 'a' }))
  await assertFails(deleteDoc(admin(operator, 'owner')))
})

it('lets only the configured owner delete profiles, even when a legacy admin is active', async () => {
  const operator = dbFor('operator')
  const legacy = dbFor('legacy-admin')
  await expectRole(legacy, 'legacy-admin', 'member')
  await assertFails(deleteDoc(member(legacy, 'b')))
  await assertFails(setDoc(member(operator, 'someone'), valid()))
  await assertFails(updateDoc(member(operator, 'b'), { nickname: '수정', updatedAt: serverTimestamp() }))
  await assertSucceeds(firestoreStore(operator).deleteMember('b'))
  expect((await getDoc(member(operator, 'b'))).exists()).toBe(false)
  await assertSucceeds(setDoc(member(dbFor('b'), 'b'), valid('다시 등록')))
})

it('denies deletions while no owner is configured and revokes the previous owner when changed', async () => {
  const operator = dbFor('operator')
  const next = dbFor('a')
  await environment.withSecurityRulesDisabled((context) => deleteDoc(admin(emulatorDb(context), 'owner')))
  await expectRole(operator, 'operator', 'member')
  await assertFails(deleteDoc(member(operator, 'b')))
  await assertFails(setDoc(admin(next, 'owner'), { uid: 'a' }))
  await environment.withSecurityRulesDisabled((context) => setDoc(admin(emulatorDb(context), 'owner'), { uid: 'a' }))
  await expectRole(next, 'a', 'owner')
  await assertFails(deleteDoc(member(operator, 'b')))
  await assertSucceeds(firestoreStore(next).deleteMember('b'))
})

it('validates required fields, nickname and types and protects both timestamps', async () => {
  const ref = member(dbFor('a'), 'a')
  const { nickname: _unused, ...incomplete } = valid()
  await assertFails(setDoc(ref, incomplete))
  await assertFails(setDoc(ref, { ...valid(), email: 'unused@example.test' }))
  await assertFails(setDoc(ref, valid(' '.repeat(3))))
  await assertFails(setDoc(ref, valid(' 솔 ')))
  await assertFails(setDoc(ref, valid('솔'.repeat(25))))
  await assertFails(setDoc(ref, { ...valid(), selectedCareerIds: 'a' }))
  await assertFails(setDoc(ref, { ...valid(), progressByCareer: [] }))
  await assertFails(setDoc(ref, { ...valid(), createdAt: Timestamp.fromMillis(1) }))
  await assertSucceeds(setDoc(ref, valid('🌿'.repeat(24))))
  const createdAt = (await getDoc(ref)).data()?.createdAt as Timestamp
  await assertFails(updateDoc(ref, { nickname: '솔', updatedAt: Timestamp.fromMillis(1) }))
  await assertFails(updateDoc(ref, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))
  expect((await getDoc(ref)).data()?.createdAt.isEqual(createdAt)).toBe(true)
})

it('uses the same profile across repeated creation and preserves concurrent independent field writes', async () => {
  const first = firestoreStore(dbFor('a'))
  const second = firestoreStore(dbFor('a'))
  await first.createProfile('a', '처음 이름')
  await Promise.all([
    first.saveChange('a', { type: 'skill-level', skillId: 'cooking', level: 25 }),
    second.saveChange('a', { type: 'skill-level', skillId: 'farming', level: 40 }),
  ])
  const current = await second.createProfile('a', '덮어쓰기 시도')
  expect(current.nickname).toBe('처음 이름')
  expect(current.skills?.levels).toMatchObject({ cooking: 25, farming: 40 })
  await expectRole(dbFor('a'), 'a', 'member')
  await expectRole(dbFor('operator'), 'operator', 'owner')
  expect((await first.listMembers()).map(({ uid }) => uid).sort()).toEqual(['a', 'b'])
})

it('lets only the owner grant and revoke staff while staff can manage members, categories, and notices', async () => {
  const operator = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const b = dbFor('b')
  const priorMember = firestoreStore(a)
  const recruit = firestoreStore(b)
  await priorMember.createProfile('a', '새 부족원')
  let role: AccessRole | undefined
  const stop = recruit.watchRole('b', (current) => { role = current }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(role).toBe('member'))
    await expect(priorMember.setStaff('a', true)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(operator.setStaff('missing', true)).rejects.toMatchObject({ code: 'permission-denied' })
    await operator.setStaff('b', true)
    await vi.waitFor(() => expect(role).toBe('staff'))
    await assertFails(getDocs(collection(b, 'staff')))
    await expect(recruit.setStaff('a', true)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(recruit.setStaff('b', false)).rejects.toMatchObject({ code: 'permission-denied' })
    await assertFails(setDoc(admin(b, 'owner'), { uid: 'b' }))
    const draft = { title: '', text: '오늘 자원 모으기' }
    await recruit.saveNotice(draft, null)
    await expect(recruit.addCategory('butchery', '지방')).resolves.toBe('지방')
    await recruit.removeCategory('뼈')
    await recruit.deleteMember('a')
    expect((await getDoc(member(b, 'a'))).exists()).toBe(false)
    await operator.setStaff('b', false)
    await vi.waitFor(() => expect(role).toBe('member'))
    await expect(recruit.deleteNotice(draft)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(recruit.removeCategory('열매')).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(recruit.addCategory('gathering', '버섯 포자')).rejects.toMatchObject({ code: 'permission-denied' })
  } finally { stop() }
})

it('opens a legacy notice with the first line and shares a titled edit while blocking stale changes', async () => {
  const a = dbFor('a')
  const guest = emulatorDb(environment.unauthenticatedContext())
  const owner = firestoreStore(dbFor('operator'))
  const viewer = firestoreStore(a)
  const legacy = { title: '', text: '오늘 집합\n저녁 8시' }
  const revised = { title: '집합 안내', text: '저녁 9시로 변경' }
  let observed: Notice | null | undefined
  const stop = viewer.watchNotice((value) => { observed = value }, (error) => { throw error })
  try {
    await assertFails(getDoc(notice(guest)))
    await expect(viewer.saveNotice(legacy, null)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(owner.saveNotice({ title: '', text: '   ' }, null)).rejects.toMatchObject({ code: 'invalid-notice' })
    await expect(owner.saveNotice({ title: '', text: '가'.repeat(1001) }, null)).rejects.toMatchObject({ code: 'invalid-notice' })
    await expect(owner.saveNotice({ ...legacy, title: '한 줄\n두 줄' }, null)).rejects.toMatchObject({ code: 'invalid-notice-title' })
    await assertFails(setDoc(notice(dbFor('operator')), { title: '제목'.repeat(51), text: '본문', updatedAt: serverTimestamp() }))
    await environment.withSecurityRulesDisabled((context) =>
      setDoc(notice(emulatorDb(context)), { text: legacy.text, updatedAt: serverTimestamp() }))
    await vi.waitFor(() => expect(observed).toEqual(legacy))
    expect(noticeTitle(observed!)).toBe('오늘 집합')
    await owner.saveNotice(revised, legacy)
    await expect(owner.saveNotice(legacy, { ...revised, title: '다른 제목' })).rejects.toMatchObject({ code: 'notice-conflict' })
    await expect(owner.deleteNotice(legacy)).rejects.toMatchObject({ code: 'notice-conflict' })
    await vi.waitFor(() => expect(observed).toEqual(revised))
    await owner.deleteNotice(revised)
    await vi.waitFor(() => expect(observed).toBeNull())
  } finally { stop() }
})

it('shares primary specialty changes and saves a validated weapon on the owner’s legacy profile', async () => {
  const b = dbFor('b')
  const a = dbFor('a')
  const actor = firestoreStore(b)
  const observer = firestoreStore(a)
  const ref = member(b, 'b')
  expect((await actor.readProfile('b'))?.primaryWeaponId).toBeUndefined()
  await assertFails(updateDoc(member(a, 'b'), { primaryWeaponId: 'bow', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(ref, { primaryWeaponId: 'staff', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(ref, { primaryWeaponId: ['bow'], updatedAt: serverTimestamp() }))

  let observed: Member[] = []
  const stop = observer.watchMembers((members) => { observed = members }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(observed.find(({ uid }) => uid === 'b')?.nickname).toBe('여울'))
    await Promise.all([
      actor.saveChange('b', { type: 'primary-weapon', weaponId: 'crossbow' }),
      actor.saveChange('b', { type: 'skill-specialties', mainSkillId: 'archery', secondarySkillIds: ['cooking'] }),
    ])
    await actor.saveChange('b', { type: 'nickname', nickname: '새 여울' })
    await vi.waitFor(() => expect(observed.find(({ uid }) => uid === 'b')).toMatchObject({
      nickname: '새 여울', primaryWeaponId: 'crossbow', skills: { mainSkillId: 'archery', secondarySkillIds: ['cooking'] },
    }))
    expect((await actor.readProfile('b'))?.primaryWeaponId).toBe('crossbow')
    expect((await getDoc(ref)).data()).toMatchObject(legacyFields)
    await actor.saveChange('b', { type: 'primary-weapon', weaponId: null })
    expect(await actor.readProfile('b')).toMatchObject({ primaryWeaponId: null, skills: { mainSkillId: 'archery' } })
  } finally {
    stop()
  }
})

it('updates skills and nickname on a legacy document without rewriting its previous fields', async () => {
  const b = dbFor('b')
  const store = firestoreStore(b)
  const secondTab = firestoreStore(dbFor('b'))
  expect((await store.readProfile('b'))?.skills).toBeUndefined()
  await Promise.all([
    store.saveChange('b', { type: 'skill-level', skillId: 'cooking', level: 60 }),
    secondTab.saveChange('b', { type: 'skill-level', skillId: 'farming', level: 25 }),
  ])
  await expect(store.saveChange('b', { type: 'skill-level', skillId: 'farming', level: 27 }))
    .rejects.toMatchObject({ code: 'invalid-skill' })
  await store.saveChange('b', { type: 'skill-specialties', mainSkillId: 'cooking', secondarySkillIds: ['archery'] })
  const saved = (await getDoc(member(b, 'b'))).data()
  expect(saved?.skills.updatedAt).toBeInstanceOf(Timestamp)
  expect(Object.keys(saved?.skills.levels).sort()).toEqual([...SKILL_IDS].sort())
  expect(saved?.skills).toMatchObject({
    mainSkillId: 'cooking', secondarySkillIds: ['archery'], levels: { cooking: 60, farming: 25, archery: 0 },
  })
  await store.saveChange('b', { type: 'nickname', nickname: '여울길' })
  const updated = (await getDoc(member(b, 'b'))).data()
  expect(updated?.skills.updatedAt.isEqual(saved?.skills.updatedAt)).toBe(true)
  expect(updated).toMatchObject(legacyFields)
  const other = await firestoreStore(dbFor('a')).readProfile('b')
  expect(other).toMatchObject({
    nickname: '여울길',
    skills: { levels: { cooking: 60, farming: 25 } },
  })
})

it('shares level 59, village progress and independent resistance changes with signed-in members', async () => {
  const b = dbFor('b')
  const a = dbFor('a')
  const store = firestoreStore(b)
  const observer = firestoreStore(a)
  const ref = member(b, 'b')
  const updatedAt = serverTimestamp()
  expect(await store.readProfile('b')).toEqual({ nickname: '여울' })

  await Promise.all([
    store.saveChange('b', { type: 'village-level', level: 25 }),
    store.saveChange('b', { type: 'resistance-level', id: 'heat', level: 100 }),
    firestoreStore(dbFor('b')).saveChange('b', { type: 'resistance-level', id: 'volcanic', level: 1 }),
    store.saveChange('b', { type: 'skill-level', skillId: 'cooking', level: 59 }),
  ])
  const expected = { villageLevel: 25, resistances: { heat: 100, volcanic: 1 }, skills: { levels: { cooking: 59 } } }
  expect(await store.readProfile('b')).toMatchObject(expected)
  expect((await observer.listMembers()).find(({ uid }) => uid === 'b')).toMatchObject(expected)
  expect((await getDoc(ref)).data()).toMatchObject(legacyFields)

  await assertFails(updateDoc(member(a, 'b'), { villageLevel: 24, updatedAt }))
  await assertFails(updateDoc(member(a, 'b'), { 'resistances.cold': 99, updatedAt }))
  await assertFails(updateDoc(ref, { villageLevel: 26, updatedAt }))
  await assertFails(updateDoc(ref, { villageLevel: -1, updatedAt }))
  await assertFails(updateDoc(ref, { 'resistances.heat': 101, updatedAt }))
  await assertFails(updateDoc(ref, { 'resistances.sun': 2.5, updatedAt }))
  await assertFails(updateDoc(ref, { 'resistances.water': 5, updatedAt }))
  await assertFails(updateDoc(ref, { 'skills.levels.cooking': 58, 'skills.updatedAt': updatedAt, updatedAt }))
  expect(await store.readProfile('b')).toMatchObject(expected)

  await store.saveChange('b', { type: 'village-level', level: 0 })
  await store.saveChange('b', { type: 'resistance-level', id: 'sun', level: 0 })
  const withZeros = (await observer.listMembers()).find(({ uid }) => uid === 'b')
  expect(withZeros).toMatchObject({ villageLevel: 0, resistances: { sun: 0 } })
  expect(withZeros?.resistances?.cold).toBeUndefined()
})

it('validates all skill levels, profile ownership and the server modification timestamp', async () => {
  const ref = member(dbFor('b'), 'b')
  const guest = environment.unauthenticatedContext()
  const validSkills = { ...EMPTY_SKILLS, updatedAt: serverTimestamp() }
  const patch = { skills: validSkills, updatedAt: serverTimestamp() }
  await assertSucceeds(updateDoc(ref, patch))
  await assertFails(updateDoc(member(dbFor('a'), 'b'), patch))
  await assertFails(updateDoc(member(dbFor('operator'), 'b'), patch))
  await assertFails(getDoc(member(emulatorDb(guest), 'b')))
  for (const level of [-5, 3, 62, 65, '60', 5.5]) {
    await assertFails(updateDoc(ref, {
      skills: { ...validSkills, levels: { ...EMPTY_SKILLS.levels, cooking: level } }, updatedAt: serverTimestamp(),
    }))
  }
  const { melee: _removed, ...incomplete } = EMPTY_SKILLS.levels
  await assertFails(updateDoc(ref, { skills: { ...validSkills, levels: incomplete }, updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(ref, {
    skills: { ...validSkills, levels: { ...EMPTY_SKILLS.levels, unknown: 10 } }, updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(ref, {
    skills: { ...validSkills, updatedAt: Timestamp.fromMillis(1) }, updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(ref, { skills: deleteField(), updatedAt: serverTimestamp() }))
})

it('accepts an unset initial specialization, then enforces one main and one or two unique secondary skills', async () => {
  const ref = member(dbFor('b'), 'b')
  const write = (mainSkillId: string | null, secondarySkillIds: string[]) => updateDoc(ref, {
    skills: { ...EMPTY_SKILLS, mainSkillId, secondarySkillIds, updatedAt: serverTimestamp() },
    updatedAt: serverTimestamp(),
  })
  await assertSucceeds(write(null, []))
  await assertFails(write(null, ['farming']))
  await assertFails(write('cooking', []))
  await assertFails(write('cooking', ['cooking']))
  await assertFails(write('cooking', ['farming', 'farming']))
  await assertFails(write('cooking', ['farming', 'melee', 'defense']))
  await assertFails(write('cooking', ['unknown']))
  await assertFails(write('unknown', ['farming']))
  await assertSucceeds(write('cooking', ['farming']))
  await assertSucceeds(write('cooking', ['farming', 'melee']))
  await assertFails(write(null, []))
})

it('shares and retains concurrent deliveries, calculates completion, and still permits a teammate to cancel', async () => {
  const day = resourceDayStart()
  const creator = firestoreStore(dbFor('a'))
  const teammate = firestoreStore(dbFor('b'))
  await creator.createProfile('a', '우나')
  const category = await firestoreStore(dbFor('operator')).addCategory('gathering', ' 건설 / 목재 ')
  const input = { name: '', category, quantity: 24, requester: '우나', minLevel: 60 }
  const legacy = { name: '나뭇잎', category: '재료', quantity: 2, requester: '우나', status: 'completed' }
  const unlimited = { ...input, name: '자유 납품', quantity: null }
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = emulatorDb(context)
    await Promise.all([['yesterday', day - 1], ['legacy', day]].map(([id, time]) =>
      setDoc(request(db, String(id)), { ...legacy, createdAt: Timestamp.fromMillis(Number(time)), updatedAt: Timestamp.fromMillis(Number(time)) })))
  })

  const received: { requests: ResourceRequest[]; error?: unknown } = { requests: [] }
  const stop = teammate.watchRequests(day, (items) => { received.requests = items }, (error) => { received.error = error })
  try {
    await creator.addRequest(input, 'a')
    await creator.addRequest(unlimited, 'a')
    await vi.waitFor(() => expect(received.requests).toHaveLength(3))
    const find = (id: string) => received.requests.find((row) => row.id === id)
    const item = received.requests.find((row) => row.name === '')!
    const open = received.requests.find((row) => row.name === unlimited.name)!
    expect(item).toMatchObject({ ...input, status: 'requested', deliveredQuantity: 0, deliveries: {} })
    expect(find('yesterday')).toBeUndefined()
    expect(find('legacy')).toMatchObject({ ...legacy, minLevel: 0, deliveredQuantity: 0, deliveries: {} })
    await expect(teammate.deliverRequest('legacy', 'b', 1)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find('legacy')).toMatchObject({ status: 'completed', deliveredQuantity: 1 }))

    await expect(teammate.deliverRequest(open.id, 'b', 100)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(open.id)).toMatchObject({ quantity: null, status: 'requested', deliveredQuantity: 100 }))
    await expect(teammate.deliverRequest(item.id, 'b', 7)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(item.id)).toMatchObject({ status: 'requested', deliveredQuantity: 7 }))
    await expect(Promise.all([creator.deliverRequest(item.id, 'a', 8), teammate.deliverRequest(item.id, 'b', 9)]))
      .resolves.toEqual([undefined, undefined])
    await vi.waitFor(() => expect(find(item.id)).toMatchObject({
      status: 'completed', deliveredQuantity: 24,
      deliveries: { a: { nickname: '우나', quantity: 8 }, b: { nickname: '여울', quantity: 16 } },
    }))
    const firstCompletion = find(item.id)!.completedAt
    expect(firstCompletion).toBeGreaterThanOrEqual(day)
    await expect(creator.deliverRequest(item.id, 'a', 4)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(item.id)).toMatchObject({
      status: 'completed', completedAt: firstCompletion, deliveredQuantity: 28, deliveries: { a: { quantity: 12 }, b: { quantity: 16 } },
    }))
    await expect(teammate.cancelRequest(item.id)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(item.id)).toBeUndefined())
    expect((await getDoc(request(dbFor('a'), item.id))).get('status')).toBe('cancelled')
    await expect(creator.deliverRequest(item.id, 'a', 1)).rejects.toMatchObject({ code: 'resource-closed' })
    expect(received.error).toBeUndefined()
  } finally {
    stop()
  }
}, 12_000)

it('carries older incomplete and unlimited requests and expires completed requests at the next Seoul midnight', async () => {
  const day = resourceDayStart()
  const yesterday = Timestamp.fromMillis(day - 1)
  const now = Timestamp.fromMillis(day)
  const memberStore = firestoreStore(dbFor('b'))
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = emulatorDb(context)
    const base = { name: '', category: '통나무', minLevel: 60, quantity: 10, requester: '우나', createdAt: yesterday }
    const partial = { deliveredQuantity: 4, deliveries: { b: { nickname: '여울', quantity: 4 } } }
    await Promise.all([
      setDoc(request(db, 'open'), { ...base, ...partial, status: 'requested', updatedAt: yesterday }),
      setDoc(request(db, 'unlimited'), { ...base, ...partial, quantity: null, status: 'requested', updatedAt: yesterday }),
      setDoc(request(db, 'expired'), { ...base, status: 'completed', completedAt: yesterday, updatedAt: now }),
      setDoc(request(db, 'legacy'), { ...base, status: 'requested', deliveredQuantity: 15, updatedAt: yesterday }),
    ])
  })
  let first: ResourceRequest[] = []
  let next: ResourceRequest[] = []
  const stop = memberStore.watchRequests(day, (items) => { first = items }, (error) => { throw error })
  const stopNext = memberStore.watchRequests(day + RESOURCE_DAY_MS, (items) => { next = items }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(first.map((item) => item.id).sort()).toEqual(['open', 'unlimited']))
    expect(first.find((item) => item.id === 'open')).toMatchObject({ deliveredQuantity: 4, deliveries: { b: { quantity: 4 } } })
    await memberStore.deliverRequest('open', 'b', 6)
    await vi.waitFor(() => expect(first.find((item) => item.id === 'open')).toMatchObject({ status: 'completed', deliveredQuantity: 10 }))
    await vi.waitFor(() => expect(next.map((item) => item.id)).toEqual(['unlimited']))
  } finally { stop(); stopNext() }
})

it('requires authentication and preserves the original request fields when other people act on it', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const guest = emulatorDb(environment.unauthenticatedContext())
  await firestoreStore(a).createProfile('a', '우나')
  const draft = {
    name: '철쭉 열매', category: '열매', minLevel: 55, quantity: 5, requester: '우나', status: 'requested',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }
  await assertSucceeds(setDoc(request(a, 'stone'), draft))
  await assertFails(getDoc(request(guest, 'stone')))
  await assertFails(getDocs(collection(guest, 'resourceRequests')))
  await assertFails(setDoc(request(guest, 'other'), draft))
  await assertFails(updateDoc(request(guest, 'stone'), { status: 'completed', updatedAt: serverTimestamp() }))
  await assertFails(setDoc(request(a, 'fraction'), { ...draft, quantity: 2.5 }))
  await assertFails(setDoc(request(a, 'unsafe-quantity'), { ...draft, quantity: Number.MAX_SAFE_INTEGER + 1 }))
  await assertFails(setDoc(request(a, 'blank'), { ...draft, category: ' ' }))
  await assertFails(setDoc(request(a, 'unknown-category'), { ...draft, category: '미등록' }))
  await assertFails(setDoc(request(a, 'spoofed-name'), { ...draft, requester: '여울' }))
  await assertFails(setDoc(request(a, 'invalid-level'), { ...draft, minLevel: 40 }))
  await assertFails(setDoc(request(a, 'fractional-level'), { ...draft, minLevel: 55.5 }))
  await assertFails(setDoc(request(a, 'backdated'), { ...draft, createdAt: Timestamp.fromMillis(0) }))
  await assertFails(setDoc(request(a, 'closed'), { ...draft, status: 'completed' }))
  await assertFails(setDoc(request(a, 'with-deliveries'), { ...draft, deliveries: {} }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'completed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { quantity: 99, status: 'completed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'unknown', updatedAt: serverTimestamp() }))
  const delivery = {
    deliveries: { b: { nickname: '여울', quantity: 2 } },
    deliveredQuantity: 2, status: 'requested', updatedAt: serverTimestamp(),
  }
  await assertFails(updateDoc(request(b, 'stone'), { ...delivery, deliveredQuantity: 3 }))
  await assertFails(updateDoc(request(b, 'stone'), { ...delivery, status: 'completed' }))
  await assertFails(updateDoc(request(b, 'stone'), { ...delivery, deliveries: { a: { nickname: '우나', quantity: 2 } } }))
  await assertFails(updateDoc(request(b, 'stone'), { ...delivery, deliveries: { b: { nickname: '우나', quantity: 2 } } }))
  await assertSucceeds(updateDoc(request(b, 'stone'), delivery))
  const reached = { ...delivery, deliveries: { b: { nickname: '여울', quantity: 5 } }, deliveredQuantity: 5 }
  await assertFails(updateDoc(request(b, 'stone'), { ...reached, updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), {
    ...reached, status: 'completed', completedAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(request(a, 'stone'), {
    ...delivery, deliveries: { a: { nickname: '우나', quantity: 1 }, b: { nickname: '여울', quantity: 1 } },
    updatedAt: serverTimestamp(),
  }))
  await assertFails(deleteDoc(request(b, 'stone')))
  await assertSucceeds(updateDoc(request(b, 'stone'), { status: 'cancelled', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'completed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'requested', updatedAt: serverTimestamp() }))
})

it('lets authors and admins revise requests without losing deliveries or the original requester', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const author = firestoreStore(a)
  const teammate = firestoreStore(b)
  const adminStore = firestoreStore(dbFor('operator'))
  await author.createProfile('a', '우나')
  const initial = { category: '기타', group: 'gathering', minLevel: 60, quantity: 5, name: '예비 재료', note: '창고에 넣어 주세요' } as const
  await expect(author.addRequest({ ...initial, requester: '우나' }, 'b')).rejects.toMatchObject({ code: 'permission-denied' })
  await author.addRequest({ ...initial, requester: '우나' }, 'a')
  let observed: ResourceRequest[] = []
  const stop = teammate.watchRequests(resourceDayStart(), (items) => { observed = items }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(observed).toHaveLength(1))
    const initialRequest = observed[0]
    expect(initialRequest).toMatchObject({ requesterId: 'a', ...initial })
    const update = { ...initial, name: '가벼운 재료', note: '광장 창고', quantity: 3 }
    await expect(teammate.editRequest(initialRequest, update)).rejects.toMatchObject({ code: 'permission-denied' })
    await assertFails(updateDoc(request(a, initialRequest.id), { note: '줄 하나\n줄 둘', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(request(a, initialRequest.id), { requesterId: 'b', updatedAt: serverTimestamp() }))
    await teammate.deliverRequest(initialRequest.id, 'b', 1)
    const readRequestInTransaction = Transaction.prototype.get
    const deliverDuringEdit = vi.spyOn(Transaction.prototype, 'get').mockImplementationOnce(async function (this: Transaction, ref) {
      const snapshot = await readRequestInTransaction.call(this, ref)
      await teammate.deliverRequest(initialRequest.id, 'b', 2)
      return snapshot
    })
    try { await author.editRequest(initialRequest, update) } finally { deliverDuringEdit.mockRestore() }
    await vi.waitFor(() => expect(observed[0]).toMatchObject({ ...update, deliveredQuantity: 3, status: 'completed',
      requester: '우나', requesterId: 'a', deliveries: { b: { nickname: '여울', quantity: 3 } } }))
    const completed = observed[0]
    expect(completed.completedAt).toEqual(expect.any(Number))
    await expect(author.editRequest(initialRequest, update)).rejects.toMatchObject({ code: 'resource-edit-conflict' })
    await adminStore.editRequest(completed, { ...update, quantity: 7, note: '' })
    await vi.waitFor(() => expect(observed[0]).toMatchObject({ quantity: 7, deliveredQuantity: 3, status: 'requested' }))
    expect(observed[0].note).toBeUndefined()
    expect(observed[0].completedAt).toBeUndefined()

    await environment.withSecurityRulesDisabled((context) => setDoc(request(emulatorDb(context), 'legacy-edit'), {
      name: '', category: '옛 재료', minLevel: 40, quantity: 2, requester: '우나', status: 'requested',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    await vi.waitFor(() => expect(observed.find(({ id }) => id === 'legacy-edit')).toBeDefined())
    const legacy = observed.find(({ id }) => id === 'legacy-edit')!
    await expect(author.editRequest(legacy, { ...legacy, note: '메모 추가' })).rejects.toMatchObject({ code: 'permission-denied' })
    await adminStore.editRequest(legacy, { ...legacy, note: '메모 추가' })
    expect((await getDoc(request(a, legacy.id))).data()).toMatchObject({ category: '옛 재료', minLevel: 40, note: '메모 추가' })
  } finally { stop() }
})

it('shares job-specific craft categories and requests and restricts category creation to owner or matching main specialty', async () => {
  const owner = firestoreStore(dbFor('operator'))
  const specialist = firestoreStore(dbFor('b'))
  const ordinary = firestoreStore(dbFor('a'))
  const guest = emulatorDb(environment.unauthenticatedContext())
  const cooking = { skillId: 'cooking' } as const
  const farming = { skillId: 'farming' } as const
  await ordinary.createProfile('a', '우나')
  await specialist.saveChange('b', { type: 'skill-specialties', mainSkillId: 'cooking', secondarySkillIds: ['farming'] })
  await owner.setStaff('a', true)
  await assertFails(getDocs(collection(guest, 'craftCategories')))
  await assertFails(getDocs(collection(guest, 'craftRequests')))
  await expect(ordinary.addCraftCategory(cooking, '간식')).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(specialist.addCraftCategory(farming, '씨앗')).rejects.toMatchObject({ code: 'permission-denied' })
  let categories: CraftCategory[] = []
  let requests: CraftRequest[] = []
  const stopCategories = ordinary.watchCraftCategories((items) => { categories = items }, (error) => { throw error })
  const stopRequests = specialist.watchCraftRequests((items) => { requests = items }, (error) => { throw error })
  try {
    await expect(specialist.addCraftCategory(cooking, ' 간식 A ')).resolves.toEqual({ ...cooking, name: '간식 A' })
    await expect(owner.addCraftCategory(cooking, '간식 a')).rejects.toMatchObject({ code: 'craft-category-exists' })
    await expect(owner.addCraftCategory(farming, '간식 A')).resolves.toEqual({ ...farming, name: '간식 A' })
    await expect(owner.addCraftCategory(cooking, '기타')).rejects.toMatchObject({ code: 'craft-category-exists' })
    await vi.waitFor(() => expect(categories).toEqual(expect.arrayContaining([
      expect.objectContaining({ skillId: 'cooking', name: '간식 A' }),
      expect.objectContaining({ skillId: 'farming', name: '간식 A' }),
    ])))
    const draft = { skillId: 'cooking', name: '구운 열매', category: '간식 A', quantity: 1, requester: '우나' } as const
    await expect(ordinary.addCraftRequest({ ...draft, skillId: 'construction' })).rejects.toMatchObject({ code: 'craft-category-missing' })
    await expect(ordinary.addCraftRequest({ ...draft, requester: '여울' })).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(ordinary.addCraftRequest({ ...draft, quantity: -1 })).rejects.toThrow('정수')
    await ordinary.addCraftRequest(draft)
    await vi.waitFor(() => expect(requests[0]).toMatchObject(draft))
    const b = dbFor('b')
    const category = doc(b, 'craftCategories', craftCategoryId(cooking, draft.category))
    await assertFails(updateDoc(category, { name: '다른 이름' }))
    await assertFails(setDoc(doc(b, 'craftCategories', 'alternate'), { skillId: 'cooking', name: draft.category, createdAt: serverTimestamp() }))
    await assertFails(setDoc(doc(b, 'craftRequests', 'forged'), {
      ...draft, requester: '여울', skillId: 'construction', createdAt: serverTimestamp(),
    }))
  } finally { stopCategories(); stopRequests() }
})

it('requires a weapon or tool branch, isolates their categories, and keeps historical requests readable', async () => {
  const b = dbFor('b')
  const a = dbFor('a')
  const specialist = firestoreStore(b)
  const ordinary = firestoreStore(a)
  const weapon = { skillId: WEAPON_TOOL_SKILL, branch: 'weapon' } as const
  const tool = { skillId: WEAPON_TOOL_SKILL, branch: 'tool' } as const
  const branchless = { skillId: WEAPON_TOOL_SKILL } as const
  await ordinary.createProfile('a', '우나')
  await specialist.saveChange('b', { type: 'skill-specialties', mainSkillId: WEAPON_TOOL_SKILL, secondarySkillIds: ['processing'] })
  const fields = { name: '제작 물품', category: '단조', quantity: 1, requester: '우나' }
  const input = { ...weapon, ...fields }
  const craftRequest = (id: string) => doc(a, 'craftRequests', id)
  const craftCategory = (id: string) => doc(b, 'craftCategories', id)
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = emulatorDb(context)
    await Promise.all([
      setDoc(doc(db, 'craftRequests', 'legacy-weapon'), { ...fields, ...branchless, createdAt: serverTimestamp() }),
      setDoc(doc(db, 'craftRequests', 'legacy-processing'), {
        ...fields, skillId: 'processing', name: '받침대', category: '기타', quantity: 2, createdAt: serverTimestamp(),
      }),
    ])
  })
  expect((await getDoc(craftRequest('legacy-weapon'))).exists()).toBe(true)
  expect((await getDoc(craftRequest('legacy-processing'))).get('skillId')).toBe('processing')
  await expect(ordinary.addCraftCategory(weapon, '단조')).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(specialist.addCraftCategory(weapon, '단조')).resolves.toEqual({ ...weapon, name: '단조' })
  await expect(ordinary.addCraftRequest({ ...input, ...tool })).rejects.toMatchObject({ code: 'craft-category-missing' })
  await assertFails(setDoc(craftRequest('cross-branch'), { ...input, ...tool, createdAt: serverTimestamp() }))
  await assertFails(setDoc(craftRequest('unclassified'), {
    ...fields, ...branchless, category: '기타', createdAt: serverTimestamp(),
  }))
  await assertFails(setDoc(craftRequest('processing'), { ...fields, skillId: 'processing', category: '기타', createdAt: serverTimestamp() }))
  await assertFails(setDoc(craftRequest('invalid-branch'), { ...input, branch: 'invalid', category: '기타', createdAt: serverTimestamp() }))
  await assertFails(setDoc(craftRequest('foreign-branch'), { ...input, skillId: 'farming', category: '기타', createdAt: serverTimestamp() }))
  await assertFails(setDoc(craftCategory(craftCategoryId(weapon, '못')), {
    ...tool, name: '못', createdAt: serverTimestamp(),
  }))
  await expect(specialist.addCraftCategory(tool, '단조')).resolves.toEqual({ ...tool, name: '단조' })
  await expect(specialist.addCraftCategory(tool, ' 단조 ')).rejects.toMatchObject({ code: 'craft-category-exists' })
  await ordinary.addCraftRequest(input)
  await ordinary.addCraftRequest({ ...input, ...tool, name: '수공구' })
  const documents = await getDocs(collection(a, 'craftRequests'))
  expect(documents.docs.filter((item) => item.get('branch')).map((item) => item.get('branch')).sort()).toEqual(['tool', 'weapon'])
})

it('allows only a matching main specialty to complete a request and keeps the first completer', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const c = dbFor('c')
  const requester = firestoreStore(a)
  const cook = firestoreStore(b)
  const otherCook = firestoreStore(c)
  const owner = firestoreStore(dbFor('operator'))
  await requester.createProfile('a', '우나')
  await otherCook.createProfile('c', '솔잎')
  await requester.saveChange('a', { type: 'skill-specialties', mainSkillId: 'farming', secondarySkillIds: ['cooking'] })
  await cook.saveChange('b', { type: 'skill-specialties', mainSkillId: 'cooking', secondarySkillIds: ['farming'] })
  await otherCook.saveChange('c', { type: 'skill-specialties', mainSkillId: 'cooking', secondarySkillIds: ['construction'] })
  const input = { skillId: 'cooking', name: '과일즙', category: '기타', quantity: 4, requester: '우나' } as const
  let items: CraftRequest[] = []
  const stop = requester.watchCraftRequests((requests) => { items = requests }, (error) => { throw error })
  try {
    await requester.addCraftRequest(input)
    await vi.waitFor(() => expect(items[0]).toMatchObject(input))
    const id = items[0].id
    const ref = doc(b, 'craftRequests', id)
    const marker = { at: serverTimestamp(), by: '여울' }
    await expect(requester.completeCraftRequest(id, 'a')).rejects.toMatchObject({ code: 'craft-completion-forbidden' })
    await expect(owner.completeCraftRequest(id, 'operator')).rejects.toMatchObject({ code: 'craft-completion-forbidden' })
    await assertFails(updateDoc(doc(a, 'craftRequests', id), { completion: { ...marker, by: '우나' } }))
    await assertFails(updateDoc(ref, { completion: { ...marker, by: '우나' } }))
    await assertFails(updateDoc(ref, { completion: { ...marker, at: Timestamp.fromMillis(0) } }))
    await assertFails(updateDoc(ref, { completion: marker, quantity: 1 }))
    await assertFails(setDoc(doc(a, 'craftRequests', 'already-done'), {
      ...input, completion: { ...marker, by: '우나' }, createdAt: serverTimestamp(),
    }))
    await expect(Promise.all([cook.completeCraftRequest(id, 'b'), cook.completeCraftRequest(id, 'b')]))
      .resolves.toEqual([undefined, undefined])
    await vi.waitFor(() => expect(items[0]).toMatchObject({ ...input, completion: { by: '여울', at: expect.any(Number) } }))
    const first = items[0].completion
    await otherCook.completeCraftRequest(id, 'c')
    await assertFails(updateDoc(doc(c, 'craftRequests', id), { completion: { at: serverTimestamp(), by: '솔잎' } }))
    expect(items[0].completion).toEqual(first)
    expect((await getDoc(ref)).get('completion.by')).toBe('여울')
  } finally { stop() }
})

it('files processing requests by operation and restricts additions and completion to the correct roles', async () => {
  const requester = firestoreStore(dbFor('a'))
  const specialist = firestoreStore(dbFor('b'))
  const owner = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const b = dbFor('b')
  const goods = { skillId: PROCESSING_SKILL, branch: PROCESSED_GOODS } as const
  const tanning = { skillId: PROCESSING_SKILL, branch: 'tanning' } as const
  await requester.createProfile('a', '우나')
  await specialist.saveChange('b', { type: 'skill-specialties', mainSkillId: PROCESSING_SKILL, secondarySkillIds: ['gathering'] })

  await expect(requester.addCraftCategory(goods, '두꺼운 판재')).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(specialist.addCraftCategory(goods, '판재')).rejects.toMatchObject({ code: 'craft-category-exists' })
  await expect(owner.addCraftCategory(tanning, '별도 무두질')).rejects.toMatchObject({ code: 'invalid-craft-branch' })
  await assertFails(setDoc(doc(b, 'craftCategories', craftCategoryId(tanning, '별도 무두질')), {
    ...tanning, name: '별도 무두질', createdAt: serverTimestamp(),
  }))
  await expect(specialist.addCraftCategory(goods, ' 두꺼운 판재 ')).resolves.toEqual({ ...goods, name: '두꺼운 판재' })

  const draft = { name: '시험 재료', requester: '우나', quantity: 2, ...tanning, category: '명반무두질 2' }
  await assertFails(setDoc(doc(a, 'craftRequests', 'wrong-processing-operation'), {
    ...draft, branch: 'metalworking', createdAt: serverTimestamp(),
  }))
  await expect(requester.addCraftRequest({ ...draft, category: '기타' })).rejects.toMatchObject({ code: 'craft-category-missing' })
  await requester.addCraftRequest(draft)
  await requester.addCraftRequest({ ...draft, branch: 'trimming', category: '압축가공' })
  await requester.addCraftRequest({ ...draft, branch: 'metalworking', category: '탄소처리 1' })
  await requester.addCraftRequest({ ...draft, ...goods, category: '금속연결뭉치' })
  await requester.addCraftRequest({ ...draft, ...goods, category: '기타' })
  await requester.addCraftRequest({ ...draft, ...goods, category: '두꺼운 판재' })

  const requests = await getDocs(collection(a, 'craftRequests'))
  expect(requests.size).toBe(6)
  const saved = requests.docs.find((item) => item.get('category') === '명반무두질 2')!
  expect(saved.data()).toMatchObject(draft)
  await expect(requester.completeCraftRequest(saved.id, 'a')).rejects.toMatchObject({ code: 'craft-completion-forbidden' })
  await specialist.completeCraftRequest(saved.id, 'b')
  expect((await getDoc(saved.ref)).get('completion.by')).toBe('여울')
})

it('saves the shared order and renamed craft category within one branch while preserving existing requests', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const owner = firestoreStore(dbFor('operator'))
  const specialist = firestoreStore(b)
  const teammate = firestoreStore(a)
  const weapon = { skillId: WEAPON_TOOL_SKILL, branch: 'weapon' } as const
  const tool = { ...weapon, branch: 'tool' } as const
  const first = '검'
  const second = '활'
  const input = { ...weapon, name: '철제 활', category: second, quantity: 1, requester: '우나' }
  await teammate.createProfile('a', '우나')
  await specialist.saveChange('b', { type: 'skill-specialties', mainSkillId: WEAPON_TOOL_SKILL, secondarySkillIds: ['processing'] })
  await owner.addCraftCategory(weapon, first)
  await owner.addCraftCategory(weapon, second)
  await owner.addCraftCategory(tool, second)
  await teammate.addCraftRequest(input)
  await expect(teammate.renameCraftCategory(weapon, second, '장궁')).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(teammate.moveCraftCategory(weapon, [first, second], second, -1)).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(owner.renameCraftCategory(weapon, second, first)).rejects.toMatchObject({ code: 'craft-category-exists' })
  let observed: CraftCategory[] = []
  const stop = teammate.watchCraftCategories((items) => { observed = items }, (error) => { throw error })
  try {
    await specialist.moveCraftCategory(weapon, [first, second], second, -1)
    await expect(owner.moveCraftCategory(weapon, [first, second], second, -1)).rejects.toMatchObject({ code: 'craft-category-conflict' })
    await expect(specialist.renameCraftCategory(weapon, second, '장궁')).resolves.toMatchObject({ ...weapon, name: '장궁', order: 1 })
    await vi.waitFor(() => expect(activeCraftCategories(observed, weapon).map((item) => item.name)).toEqual(['장궁', first]))
    expect(activeCraftCategories(observed, tool).map((item) => item.name)).toEqual([second])
    await expect(teammate.addCraftRequest(input)).rejects.toMatchObject({ code: 'craft-category-missing' })
    await assertFails(setDoc(doc(a, 'craftRequests', 'retired-category'), { ...input, createdAt: serverTimestamp() }))
    await teammate.addCraftRequest({ ...input, name: '두 번째 활', category: '장궁' })
    const stored = await getDocs(collection(a, 'craftRequests'))
    expect(stored.docs.map((item) => item.data())).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '철제 활', category: second }),
      expect.objectContaining({ name: '두 번째 활', category: '장궁' }),
    ]))
    const target = doc(b, 'craftCategories', craftCategoryId(weapon, '장궁'))
    await assertFails(updateDoc(target, { branch: 'tool' }))
    await assertFails(updateDoc(target, { order: 0 }))
  } finally { stop() }
})

it('shares grouped categories, keeps legacy entries selectable, and restricts creation to admins', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const owner = dbFor('operator')
  const guest = emulatorDb(environment.unauthenticatedContext())
  const creator = firestoreStore(owner)
  const teammate = firestoreStore(b)
  const name = '광석/A%/B%'
  const legacy = '기존 사용자 종류'
  const category = (db: Firestore, id = resourceCategoryId(name)) => doc(db, 'resourceCategories', id)
  const draft = { name, group: 'gathering', createdAt: serverTimestamp() }
  await environment.withSecurityRulesDisabled((context) => setDoc(category(emulatorDb(context), resourceCategoryId(legacy)), {
    name: legacy, createdAt: serverTimestamp(),
  }))
  await assertFails(getDocs(collection(guest, 'resourceCategories')))
  await assertFails(setDoc(category(guest), draft))
  await assertFails(setDoc(category(a), draft))
  await assertFails(setDoc(category(owner, 'alternate-id'), draft))
  await assertFails(setDoc(category(owner), { ...draft, group: 'invalid' }))
  await expect(creator.addCategory('materials', ' 뼈 ')).rejects.toMatchObject({ code: 'resource-category-exists' })
  let values: ResourceOption[] = []
  const stop = teammate.watchCategories((items) => { values = items }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(values).toContainEqual({ name: legacy, group: 'materials' }))
    for (const name of ['버섯', '진흙', '덩굴']) {
      expect(values).toContainEqual({ name, group: 'gathering' })
      await teammate.addRequest({ name: '', category: name, minLevel: 60, quantity: 1, requester: '여울' }, 'b')
    }
    await expect(creator.addCategory('gathering', ` ${name} `)).resolves.toBe(name)
    await vi.waitFor(() => expect(values).toContainEqual({ name, group: 'gathering' }))
    await expect(creator.addCategory('butchery', name.toLowerCase())).rejects.toMatchObject({ code: 'resource-category-exists' })
    await teammate.addRequest({ name: '', category: legacy, minLevel: 60, quantity: 2, requester: '여울' }, 'b')
    const restored = await assertSucceeds(getDoc(category(b)))
    expect(restored.get('name')).toBe(name)
    expect(restored.get('group')).toBe('gathering')
    await assertFails(setDoc(category(b), draft))
    await assertFails(deleteDoc(category(b)))
  } finally {
    stop()
  }
})

it('lets an admin move and rename resource types while existing requests retain the original label', async () => {
  const operator = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const memberStore = firestoreStore(a)
  await memberStore.createProfile('a', '우나')
  await memberStore.addRequest({ name: '', category: '뼈', minLevel: 60, quantity: 3, requester: '우나' }, 'a')
  const matching = (name: string) => doc(a, 'resourceCategories', resourceCategoryId(name))
  await assertFails(setDoc(matching('뼈'), { name: '뼈', disabled: true, createdAt: serverTimestamp() }))
  await expect(memberStore.renameCategory('뼈', '큰 뼈')).rejects.toMatchObject({ code: 'permission-denied' })
  expect((await getDoc(matching('큰 뼈'))).exists()).toBe(false)
  await expect(operator.renameCategory('뼈', '통나무')).rejects.toMatchObject({ code: 'resource-category-exists' })
  let categories: ResourceOption[] = []
  const stop = memberStore.watchCategories((current) => { categories = current }, (error) => { throw error })
  try {
    await expect(operator.renameCategory('뼈', '뼈', 'materials')).resolves.toBe('뼈')
    await vi.waitFor(() => expect(categories).toContainEqual({ name: '뼈', group: 'materials' }))
    await expect(operator.renameCategory('뼈', ' 큰 뼈 ', 'butchery')).resolves.toBe('큰 뼈')
    await vi.waitFor(() => expect(categories).toContainEqual({ name: '큰 뼈', group: 'butchery' }))
    await assertFails(updateDoc(matching('큰 뼈'), { disabled: true }))
    await expect(memberStore.addRequest({ name: '', category: '뼈', minLevel: 60, quantity: 3, requester: '우나' }, 'a'))
      .rejects.toMatchObject({ code: 'permission-denied' })
    await memberStore.addRequest({ name: '', category: '큰 뼈', minLevel: 60, quantity: 3, requester: '우나' }, 'a')
    const requests = await getDocs(collection(a, 'resourceRequests'))
    expect(requests.docs.map((item) => item.get('category')).sort()).toEqual(['뼈', '큰 뼈'].sort())
    await expect(operator.renameCategory('큰 뼈', '뼈')).resolves.toBe('뼈')
    await vi.waitFor(() => expect(categories.map(({ name }) => name)).toEqual(RESOURCE_CATEGORIES))
  } finally { stop() }
})

it('lets admins remove and restore categories without affecting existing requests', async () => {
  const operator = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const memberStore = firestoreStore(a)
  await memberStore.createProfile('a', '우나')
  const custom = await operator.addCategory('gathering', '광석')
  const input = { name: '', category: custom, minLevel: 60, quantity: 3, requester: '우나' }
  await memberStore.addRequest(input, 'a')
  await expect(memberStore.removeCategory(custom)).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(memberStore.removeCategory('뼈')).rejects.toMatchObject({ code: 'permission-denied' })
  let categories: ResourceOption[] = []
  const stop = memberStore.watchCategories((current) => { categories = current }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(categories).toContainEqual({ name: custom, group: 'gathering' }))
    await operator.removeCategory(custom)
    await operator.removeCategory('뼈')
    await vi.waitFor(() => expect(categories.map(({ name }) => name)).toEqual(RESOURCE_CATEGORIES.filter((name) => name !== '뼈')))
    await expect(memberStore.addRequest(input, 'a')).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(memberStore.addRequest({ ...input, category: '뼈' }, 'a')).rejects.toMatchObject({ code: 'permission-denied' })
    const requests = await getDocs(collection(a, 'resourceRequests'))
    expect(requests.size).toBe(1)
    const [original] = requests.docs
    expect(original.data()).toMatchObject({ ...input, status: 'requested' })
    await memberStore.deliverRequest(original.id, 'a', 3)
    expect((await getDoc(original.ref)).data()).toMatchObject({ ...input, deliveredQuantity: 3 })
    await operator.addCategory('gathering', custom)
    await vi.waitFor(() => expect(categories).toContainEqual({ name: custom, group: 'gathering' }))
  } finally { stop() }
})
