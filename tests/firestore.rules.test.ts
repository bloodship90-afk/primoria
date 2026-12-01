import { readFileSync } from 'node:fs'
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestContext, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, type Firestore,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { firestoreStore } from '../src/lib/firebase'
import { newProfile, type Member } from '../src/lib/model'
import { RESOURCE_CATEGORIES, resourceCategoryId, resourceDayStart, type ResourceRequest } from '../src/lib/resources'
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
    await recruit.saveNotice('오늘 자원 모으기', null)
    await recruit.removeCategory('뼈')
    await recruit.deleteMember('a')
    expect((await getDoc(member(b, 'a'))).exists()).toBe(false)
    await operator.setStaff('b', false)
    await vi.waitFor(() => expect(role).toBe('member'))
    await expect(recruit.deleteNotice('오늘 자원 모으기')).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(recruit.removeCategory('열매')).rejects.toMatchObject({ code: 'permission-denied' })
  } finally { stop() }
})

it('shares the current notice and rejects invalid text and stale edits or removal', async () => {
  const a = dbFor('a')
  const guest = emulatorDb(environment.unauthenticatedContext())
  const owner = firestoreStore(dbFor('operator'))
  const viewer = firestoreStore(a)
  let text: string | null | undefined
  const stop = viewer.watchNotice((value) => { text = value }, (error) => { throw error })
  try {
    await assertFails(getDoc(notice(guest)))
    await expect(viewer.saveNotice('권한 없는 입력', null)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(owner.saveNotice('   ', null)).rejects.toMatchObject({ code: 'invalid-notice' })
    await expect(owner.saveNotice('가'.repeat(1001), null)).rejects.toMatchObject({ code: 'invalid-notice' })
    await owner.saveNotice('  오늘 집합\n저녁 8시  ', null)
    await vi.waitFor(() => expect(text).toBe('오늘 집합\n저녁 8시'))
    await owner.saveNotice('저녁 9시로 변경', '오늘 집합\n저녁 8시')
    await expect(owner.saveNotice('이전 창에서 저장', '오늘 집합\n저녁 8시')).rejects.toMatchObject({ code: 'notice-conflict' })
    await expect(owner.deleteNotice('오늘 집합\n저녁 8시')).rejects.toMatchObject({ code: 'notice-conflict' })
    await vi.waitFor(() => expect(text).toBe('저녁 9시로 변경'))
    await owner.deleteNotice('저녁 9시로 변경')
    await vi.waitFor(() => expect(text).toBeNull())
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
  const category = await creator.addCategory(' 건설 / 목재 ')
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
    await creator.addRequest(input)
    await creator.addRequest(unlimited)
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
    await expect(creator.deliverRequest(item.id, 'a', 4)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(item.id)).toMatchObject({
      status: 'completed', deliveredQuantity: 28, deliveries: { a: { quantity: 12 }, b: { quantity: 16 } },
    }))
    await expect(teammate.cancelRequest(item.id)).resolves.toBeUndefined()
    await vi.waitFor(() => expect(find(item.id)?.status).toBe('cancelled'))
    await expect(creator.deliverRequest(item.id, 'a', 1)).rejects.toMatchObject({ code: 'permission-denied' })
    expect(received.error).toBeUndefined()
  } finally {
    stop()
  }
}, 12_000)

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
  await assertFails(updateDoc(request(a, 'stone'), {
    ...delivery, deliveries: { a: { nickname: '우나', quantity: 1 }, b: { nickname: '여울', quantity: 1 } },
    updatedAt: serverTimestamp(),
  }))
  await assertFails(deleteDoc(request(b, 'stone')))
  await assertSucceeds(updateDoc(request(b, 'stone'), { status: 'cancelled', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'completed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(request(b, 'stone'), { status: 'requested', updatedAt: serverTimestamp() }))
})

it('shares custom categories and allows only one authenticated creation for a canonical category', async () => {
  const a = dbFor('a')
  const b = dbFor('b')
  const guest = emulatorDb(environment.unauthenticatedContext())
  const creator = firestoreStore(a)
  const teammate = firestoreStore(b)
  const name = '광석/A%/B%'
  const category = (db: Firestore, id = resourceCategoryId(name)) => doc(db, 'resourceCategories', id)
  const draft = { name, createdAt: serverTimestamp() }
  await assertFails(getDocs(collection(guest, 'resourceCategories')))
  await assertFails(setDoc(category(guest), draft))
  await assertFails(setDoc(category(a, 'alternate-id'), draft))
  await assertFails(setDoc(category(a, resourceCategoryId('뼈')), { ...draft, name: '뼈' }))
  await expect(creator.addCategory(' 뼈 ')).rejects.toMatchObject({ code: 'resource-category-exists' })
  let values: string[] = []
  const stop = teammate.watchCategories((items) => { values = items }, (error) => { throw error })
  try {
    await expect(creator.addCategory(` ${name} `)).resolves.toBe(name)
    await vi.waitFor(() => expect(values).toEqual([...RESOURCE_CATEGORIES, name]))
    await expect(teammate.addCategory(name.toLowerCase())).rejects.toMatchObject({ code: 'resource-category-exists' })
    const restored = await assertSucceeds(getDoc(category(b)))
    expect(restored.get('name')).toBe(name)
    await assertFails(setDoc(category(b), draft))
    await assertFails(deleteDoc(category(b)))
  } finally {
    stop()
  }
})

it('only the owner can rename resource types and existing requests retain the original label', async () => {
  const operator = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const memberStore = firestoreStore(a)
  await memberStore.createProfile('a', '우나')
  await memberStore.addRequest({ name: '', category: '뼈', minLevel: 60, quantity: 3, requester: '우나' })
  const matching = (name: string) => doc(a, 'resourceCategories', resourceCategoryId(name))
  await assertFails(setDoc(matching('뼈'), { name: '뼈', disabled: true, createdAt: serverTimestamp() }))
  await expect(memberStore.renameCategory('뼈', '큰 뼈')).rejects.toMatchObject({ code: 'permission-denied' })
  expect((await getDoc(matching('큰 뼈'))).exists()).toBe(false)
  await expect(operator.renameCategory('뼈', '통나무')).rejects.toMatchObject({ code: 'resource-category-exists' })
  let categories: string[] = []
  const stop = memberStore.watchCategories((current) => { categories = current }, (error) => { throw error })
  try {
    await expect(operator.renameCategory('뼈', ' 큰 뼈 ')).resolves.toBe('큰 뼈')
    await vi.waitFor(() => expect(categories).toEqual([...RESOURCE_CATEGORIES.slice(1), '큰 뼈']))
    await assertFails(updateDoc(matching('큰 뼈'), { disabled: true }))
    await expect(memberStore.addRequest({ name: '', category: '뼈', minLevel: 60, quantity: 3, requester: '우나' }))
      .rejects.toMatchObject({ code: 'permission-denied' })
    await memberStore.addRequest({ name: '', category: '큰 뼈', minLevel: 60, quantity: 3, requester: '우나' })
    const requests = await getDocs(collection(a, 'resourceRequests'))
    expect(requests.docs.map((item) => item.get('category')).sort()).toEqual(['뼈', '큰 뼈'].sort())
    await expect(operator.renameCategory('큰 뼈', '뼈')).resolves.toBe('뼈')
    await vi.waitFor(() => expect(categories).toEqual([...RESOURCE_CATEGORIES]))
  } finally { stop() }
})

it('only the owner can remove a built-in or custom type from the catalog without affecting existing requests', async () => {
  const operator = firestoreStore(dbFor('operator'))
  const a = dbFor('a')
  const memberStore = firestoreStore(a)
  await memberStore.createProfile('a', '우나')
  const custom = await memberStore.addCategory('광석')
  const input = { name: '', category: custom, minLevel: 60, quantity: 3, requester: '우나' }
  await memberStore.addRequest(input)
  await expect(memberStore.removeCategory(custom)).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(memberStore.removeCategory('뼈')).rejects.toMatchObject({ code: 'permission-denied' })
  let categories: string[] = []
  const stop = memberStore.watchCategories((current) => { categories = current }, (error) => { throw error })
  try {
    await vi.waitFor(() => expect(categories).toContain(custom))
    await operator.removeCategory(custom)
    await operator.removeCategory('뼈')
    await vi.waitFor(() => expect(categories).toEqual([...RESOURCE_CATEGORIES.slice(1)]))
    await expect(memberStore.addRequest(input)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(memberStore.addRequest({ ...input, category: '뼈' })).rejects.toMatchObject({ code: 'permission-denied' })
    const requests = await getDocs(collection(a, 'resourceRequests'))
    expect(requests.size).toBe(1)
    const [original] = requests.docs
    expect(original.data()).toMatchObject({ ...input, status: 'requested' })
    await memberStore.deliverRequest(original.id, 'a', 3)
    expect((await getDoc(original.ref)).data()).toMatchObject({ ...input, deliveredQuantity: 3 })
  } finally { stop() }
})
