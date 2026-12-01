import { applyChange, newProfile, validateNotice, type Member, type Profile } from './model'
import { readSkills, type Skills } from './skills'
import {
  activeResourceCategories, applyResourceDelivery, assertActiveCategory, assertCategoryRename, readResourceLevel,
  resourceCategoryId, RESOURCE_DAY_MS, validateNewResourceCategory, validateResource, validateResourceCategoryName,
  type ResourceCategory, type ResourceRequest,
} from './resources'
import type { Store } from './store'

const SESSION = 'durango-career-demo:session'
const PROFILES = 'durango-career-demo:profiles:v1'
const REQUESTS = 'durango-resource-demo:requests:v1'
const CATEGORIES = 'durango-resource-demo:categories:v1'
const STAFF = 'durango-demo:staff:v1'
const NOTICE = 'durango-demo:notice:v1'
const DEMO_UID = 'demo-player'
type DemoProfile = Profile & { skills?: Skills & { updatedAt?: string } }

const samples: Record<string, DemoProfile> = {
  'demo-leaf': {
    ...newProfile('솔잎'),
    skills: readSkills({ levels: { gathering: 45, survival: 25 }, mainSkillId: 'gathering', secondarySkillIds: ['survival'] }),
  },
  'demo-stream': {
    ...newProfile('여울'),
    skills: readSkills({
      levels: { cooking: 60, 'weapon-toolcraft': 40, processing: 20 },
      mainSkillId: 'weapon-toolcraft', secondarySkillIds: ['cooking', 'processing'],
    }),
  },
  'demo-wood': {
    ...newProfile('나무결'),
    skills: readSkills({
      levels: { cooking: 35, farming: 60, gathering: 30 },
      mainSkillId: 'cooking', secondarySkillIds: ['farming'],
    }),
  },
  'demo-light': newProfile('볕들'),
}

export function demoStore(): Store {
  const read = (): Record<string, DemoProfile> => {
    const stored = localStorage.getItem(PROFILES)
    return stored === null ? samples : JSON.parse(stored)
  }
  const readMembers = (): Member[] => Object.entries(read()).map(([uid, profile]) => ({ ...profile, uid }))
  const uid = () => localStorage.getItem(SESSION) === DEMO_UID ? DEMO_UID : null
  const subscribers = new Set<(uid: string | null) => void>()
  const notify = () => subscribers.forEach((listener) => listener(uid()))
  const readItems = <T>(key: string): T[] => JSON.parse(localStorage.getItem(key) ?? '[]')
  const readStaff = () => readItems<string>(STAFF)
  const readNotice = (): string | null => JSON.parse(localStorage.getItem(NOTICE) ?? 'null')
  const readCategories = () => readItems<ResourceCategory | string>(CATEGORIES)
    .map((entry) => typeof entry === 'string' ? { name: entry } : entry)
  const readRequests = () => readItems<ResourceRequest>(REQUESTS).map((item) => ({
    ...item, minLevel: readResourceLevel(item.minLevel), deliveredQuantity: item.deliveredQuantity ?? 0, deliveries: item.deliveries ?? {},
  }))
  const writeLocal = (key: string, value: unknown) => {
    localStorage.setItem(key, JSON.stringify(value))
    window.dispatchEvent(new Event(key))
  }
  const write = (profiles: Record<string, DemoProfile>) => writeLocal(PROFILES, profiles)
  const watchLocal = <T>(key: string, readValue: () => T, onData: (value: T) => void, onError: (error: unknown) => void) => {
    const publish = () => {
      try { onData(readValue()) } catch (error) { onError(error) }
    }
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) publish()
    }
    window.addEventListener(key, publish)
    window.addEventListener('storage', sync)
    publish()
    return () => {
      window.removeEventListener(key, publish)
      window.removeEventListener('storage', sync)
    }
  }

  return {
    watchAuth(onUser, onError) {
      try {
        onUser(uid())
        subscribers.add(onUser)
      } catch (error) {
        onError(error)
      }
      const sync = (event: StorageEvent) => {
        if (event.key === SESSION || event.key === null) {
          try { onUser(uid()) } catch (error) { onError(error) }
        }
      }
      window.addEventListener('storage', sync)
      return () => {
        subscribers.delete(onUser)
        window.removeEventListener('storage', sync)
      }
    },
    async login() {
      localStorage.setItem(SESSION, DEMO_UID)
      notify()
    },
    async logout() {
      localStorage.removeItem(SESSION)
      notify()
    },
    async readProfile(id) { return read()[id] ?? null },
    async createProfile(id, nickname) {
      const profiles = read()
      if (profiles[id]) return profiles[id]
      const profile = newProfile(nickname)
      write({ ...profiles, [id]: profile })
      return profile
    },
    async saveChange(id, change) {
      const profiles = read()
      const current = profiles[id]
      if (!current) throw { code: 'not-found' }
      const next: DemoProfile = applyChange(current, change)
      if (next.skills && current.skills !== next.skills) {
        next.skills = { ...next.skills, updatedAt: new Date().toISOString() }
      }
      write({ ...profiles, [id]: next })
    },
    async listMembers() { return readMembers() },
    watchMembers: (onData, onError) => watchLocal(PROFILES, readMembers, onData, onError),
    watchRole: (id, onData, onError) => watchLocal(STAFF, () =>
      id === DEMO_UID ? 'owner' : readStaff().includes(id) ? 'staff' : 'member', onData, onError),
    watchStaff: (onData, onError) => watchLocal(STAFF, readStaff, onData, onError),
    async setStaff(id, enabled) {
      if (uid() !== DEMO_UID || id === DEMO_UID) throw { code: 'permission-denied' }
      if (enabled && !read()[id]) throw { code: 'not-found' }
      const next = new Set(readStaff())
      if (enabled) next.add(id)
      else next.delete(id)
      writeLocal(STAFF, [...next])
    },
    watchNotice: (onData, onError) => watchLocal(NOTICE, readNotice, onData, onError),
    async saveNotice(input, expected) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      if (readNotice() !== expected) throw { code: 'notice-conflict' }
      writeLocal(NOTICE, validateNotice(input))
    },
    async deleteNotice(expected) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      if (readNotice() !== expected) throw { code: 'notice-conflict' }
      writeLocal(NOTICE, null)
    },
    async deleteMember(id) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const profiles = { ...read() }
      delete profiles[id]
      write(profiles)
    },
    watchCategories: (onData, onError) => watchLocal(CATEGORIES, () => activeResourceCategories(readCategories()), onData, onError),
    async addCategory(input) {
      if (!uid()) throw { code: 'permission-denied' }
      const name = validateNewResourceCategory(input)
      const categories = readCategories()
      if (categories.some((category) => resourceCategoryId(category.name) === resourceCategoryId(name))) {
        throw { code: 'resource-category-exists' }
      }
      writeLocal(CATEGORIES, [...categories, { name }])
      return name
    },
    async renameCategory(from, input) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const name = validateResourceCategoryName(input)
      const entries = new Map(readCategories().map((entry) => [resourceCategoryId(entry.name), entry]))
      const sourceId = resourceCategoryId(from)
      const targetId = resourceCategoryId(name)
      assertCategoryRename(from, name, entries.get(sourceId), entries.get(targetId))
      if (sourceId !== targetId) entries.set(sourceId, { name: from, disabled: true })
      entries.set(targetId, { name })
      writeLocal(CATEGORIES, [...entries.values()])
      return name
    },
    async removeCategory(name) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const entries = new Map(readCategories().map((entry) => [resourceCategoryId(entry.name), entry]))
      const id = resourceCategoryId(name)
      assertActiveCategory(name, entries.get(id))
      entries.set(id, { name, disabled: true })
      writeLocal(CATEGORIES, [...entries.values()])
    },
    watchRequests(day, onData, onError) {
      return watchLocal(REQUESTS, readRequests, (items) => onData(items
        .filter(({ createdAt }) => createdAt >= day && createdAt < day + RESOURCE_DAY_MS)), onError)
    },
    async addRequest(input) {
      const currentUid = uid()
      if (!currentUid) throw { code: 'permission-denied' }
      const data = validateResource(input)
      if (read()[currentUid]?.nickname !== data.requester) throw { code: 'permission-denied' }
      if (!activeResourceCategories(readCategories()).includes(data.category)) {
        throw { code: 'resource-category-missing' }
      }
      const request: ResourceRequest = {
        ...data, id: crypto.randomUUID(), status: 'requested', createdAt: Date.now(), deliveredQuantity: 0, deliveries: {},
      }
      writeLocal(REQUESTS, [request, ...readRequests()])
    },
    async deliverRequest(id, contributorUid, quantity) {
      const currentUid = uid()
      const contributor = currentUid && currentUid === contributorUid ? read()[currentUid] : null
      if (!contributor) throw { code: 'permission-denied' }
      const items = readRequests()
      const item = items.find((request) => request.id === id)
      if (!item) throw { code: 'resource-missing' }
      const delivery = applyResourceDelivery(item, contributorUid, contributor.nickname, quantity)
      writeLocal(REQUESTS, items.map((request) => request.id === id ? { ...request, ...delivery } : request))
    },
    async cancelRequest(id) {
      if (!uid()) throw { code: 'permission-denied' }
      const items = readRequests()
      const request = items.find((item) => item.id === id)
      if (!request) throw { code: 'resource-missing' }
      if (request.status !== 'cancelled') {
        writeLocal(REQUESTS, items.map((item) => item.id === id ? { ...item, status: 'cancelled' } : item))
      }
    },
  }
}
