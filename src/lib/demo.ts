import { applyChange, newProfile, sameNotice, validateNotice, type Member, type Notice, type Profile } from './model'
import {
  activeCraftCategories, builtInCraftCategories, craftCategoryId, isCraftSkill, isCurrentCraftRequest, moveCraftName, validateCraftCategory, validateCraftRequest,
  type CraftCategory, type CraftRequest,
} from './craft'
import { readSkills, type Skills } from './skills'
import {
  activeResourceCategories, applyResourceDelivery, assertActiveCategory, assertAvailableCategory, assertCategoryRename, isResourceVisible, readResourceLevel,
  resourceCategoryGroup, resourceCategoryId, resourceEditStatus, validateResource, validateResourceDetails, validateResourceCategoryName, validateResourceGroup,
  type ResourceCategory, type ResourceRequest,
} from './resources'
import type { Store } from './store'

const SESSION = 'durango-career-demo:session'
const PROFILES = 'durango-career-demo:profiles:v1'
const REQUESTS = 'durango-resource-demo:requests:v1'
const CATEGORIES = 'durango-resource-demo:categories:v1'
const STAFF = 'durango-demo:staff:v1'
const NOTICE = 'durango-demo:notice:v1'
const CRAFT_REQUESTS = 'durango-demo:craft-requests:v1'
const CRAFT_CATEGORIES = 'durango-demo:craft-categories:v1'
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
  const readNotice = (): Notice | null => {
    const stored: Notice | string | null = JSON.parse(localStorage.getItem(NOTICE) ?? 'null')
    return typeof stored === 'string' ? { title: '', text: stored } : stored
  }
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
      if (!sameNotice(readNotice(), expected)) throw { code: 'notice-conflict' }
      writeLocal(NOTICE, validateNotice(input))
    },
    async deleteNotice(expected) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      if (!sameNotice(readNotice(), expected)) throw { code: 'notice-conflict' }
      writeLocal(NOTICE, null)
    },
    async deleteMember(id) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const profiles = { ...read() }
      delete profiles[id]
      write(profiles)
    },
    watchCategories: (onData, onError) => watchLocal(CATEGORIES, () => activeResourceCategories(readCategories()), onData, onError),
    async addCategory(group, input) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const name = validateResourceCategoryName(input)
      validateResourceGroup(group)
      const categories = readCategories()
      const id = resourceCategoryId(name)
      assertAvailableCategory(name, categories.find((category) => resourceCategoryId(category.name) === id))
      writeLocal(CATEGORIES, [...categories.filter((category) => resourceCategoryId(category.name) !== id), { name, group }])
      return name
    },
    async renameCategory(from, input, group) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const name = validateResourceCategoryName(input)
      const entries = new Map(readCategories().map((entry) => [resourceCategoryId(entry.name), entry]))
      const sourceId = resourceCategoryId(from)
      const targetId = resourceCategoryId(name)
      const source = entries.get(sourceId)
      assertCategoryRename(from, name, source, entries.get(targetId))
      const nextGroup = validateResourceGroup(group ?? resourceCategoryGroup(from, source))
      if (sourceId !== targetId) entries.set(sourceId, { name: from, disabled: true })
      entries.set(targetId, { name, group: nextGroup })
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
      return watchLocal(REQUESTS, readRequests, (items) => onData(items.filter((item) => isResourceVisible(item, day))), onError)
    },
    async addRequest(input, requesterId) {
      const currentUid = uid()
      if (!currentUid || currentUid !== requesterId) throw { code: 'permission-denied' }
      const data = validateResource(input)
      if (read()[currentUid]?.nickname !== data.requester) throw { code: 'permission-denied' }
      assertActiveCategory(data.category, readCategories().find(({ name }) => resourceCategoryId(name) === resourceCategoryId(data.category)))
      const request: ResourceRequest = {
        ...data, requesterId, id: crypto.randomUUID(), status: 'requested', createdAt: Date.now(), deliveredQuantity: 0, deliveries: {},
      }
      writeLocal(REQUESTS, [request, ...readRequests()])
    },
    async editRequest(expected, input) {
      const currentUid = uid()
      const items = readRequests()
      const current = items.find((item) => item.id === expected.id)
      if (!current) throw { code: 'resource-missing' }
      if (!currentUid || (currentUid !== DEMO_UID && currentUid !== current.requesterId)) throw { code: 'permission-denied' }
      const updated = validateResourceDetails(input, current)
      const status = resourceEditStatus(current, expected, updated.quantity)
      if (updated.category !== current.category) {
        assertActiveCategory(updated.category, readCategories().find(({ name }) => resourceCategoryId(name) === resourceCategoryId(updated.category)))
      }
      const completedAt = status === 'completed'
        ? current.status === 'completed' ? current.completedAt ?? current.createdAt : Date.now()
        : undefined
      writeLocal(REQUESTS, items.map((item) => item.id === expected.id
        ? { ...item, ...updated, group: updated.group, note: updated.note, status, completedAt } : item))
    },
    async deliverRequest(id, contributorUid, quantity) {
      const currentUid = uid()
      const contributor = currentUid && currentUid === contributorUid ? read()[currentUid] : null
      if (!contributor) throw { code: 'permission-denied' }
      const items = readRequests()
      const item = items.find((request) => request.id === id)
      if (!item) throw { code: 'resource-missing' }
      const delivery = applyResourceDelivery(item, contributorUid, contributor.nickname, quantity)
      const completedAt = delivery.status === 'completed'
        ? item.completedAt ?? (item.status === 'completed' ? item.createdAt : Date.now()) : undefined
      writeLocal(REQUESTS, items.map((request) => request.id === id ? { ...request, ...delivery, completedAt } : request))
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
    watchCraftRequests: (onData, onError) => watchLocal(CRAFT_REQUESTS, () => readItems<CraftRequest>(CRAFT_REQUESTS), onData, onError),
    watchCraftCategories: (onData, onError) => watchLocal(CRAFT_CATEGORIES, () => readItems<CraftCategory>(CRAFT_CATEGORIES), onData, onError),
    async addCraftRequest(input) {
      const data = validateCraftRequest(input)
      const currentUid = uid()
      if (!currentUid || read()[currentUid]?.nickname !== data.requester) throw { code: 'permission-denied' }
      if (!builtInCraftCategories(data).includes(data.category) && !readItems<CraftCategory>(CRAFT_CATEGORIES)
        .some((entry) => entry.skillId === data.skillId && entry.branch === data.branch && entry.name === data.category && !entry.disabled)) {
        throw { code: 'craft-category-missing' }
      }
      writeLocal(CRAFT_REQUESTS, [
        { ...data, id: crypto.randomUUID(), createdAt: Date.now() }, ...readItems<CraftRequest>(CRAFT_REQUESTS),
      ])
    },
    async completeCraftRequest(id, memberUid) {
      const currentUid = uid()
      if (!currentUid || memberUid !== currentUid) throw { code: 'permission-denied' }
      const items = readItems<CraftRequest>(CRAFT_REQUESTS)
      const request = items.find((item) => item.id === id)
      const member = read()[currentUid]
      if (!request) throw { code: 'craft-request-missing' }
      if (!isCraftSkill(request.skillId) || !isCurrentCraftRequest(request) || member?.skills?.mainSkillId !== request.skillId) {
        throw { code: 'craft-completion-forbidden' }
      }
      if (request.completion) return
      const completion = { at: Date.now(), by: member.nickname }
      writeLocal(CRAFT_REQUESTS, items.map((item) => item.id === id ? { ...item, completion } : item))
    },
    async addCraftCategory(scope, input) {
      const currentUid = uid()
      if (currentUid !== DEMO_UID) throw { code: 'permission-denied' }
      const category = validateCraftCategory(scope, input)
      const entries = readItems<CraftCategory>(CRAFT_CATEGORIES)
      const id = craftCategoryId(category, category.name)
      const matching = entries.find((entry) => craftCategoryId(entry, entry.name) === id)
      if (matching && !matching.disabled) throw { code: 'craft-category-exists' }
      writeLocal(CRAFT_CATEGORIES, [...entries.filter((entry) => entry !== matching), category])
      return category
    },
    async renameCraftCategory(scope, from, input) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const category = validateCraftCategory(scope, input)
      const entries = new Map(readItems<CraftCategory>(CRAFT_CATEGORIES).map((entry) => [craftCategoryId(entry, entry.name), entry]))
      const sourceId = craftCategoryId(scope, from)
      const targetId = craftCategoryId(category, category.name)
      const source = entries.get(sourceId)
      if (source?.name !== from || source.disabled) throw { code: 'craft-category-conflict' }
      if (sourceId !== targetId) {
        const target = entries.get(targetId)
        if (target && !target.disabled) throw { code: 'craft-category-exists' }
        entries.set(sourceId, { ...source, disabled: true })
      }
      const renamed = source.order === undefined ? category : { ...category, order: source.order }
      entries.set(targetId, renamed)
      writeLocal(CRAFT_CATEGORIES, [...entries.values()])
      return renamed
    },
    async moveCraftCategory(scope, expected, name, direction) {
      if (uid() !== DEMO_UID) throw { code: 'permission-denied' }
      const entries = readItems<CraftCategory>(CRAFT_CATEGORIES)
      const current = activeCraftCategories(entries, scope)
      const order = moveCraftName(current, expected, name, direction)
      const positions = new Map(order.map((entry, index) => [entry, index + 1]))
      writeLocal(CRAFT_CATEGORIES, entries.map((entry) => current.includes(entry) ? { ...entry, order: positions.get(entry.name) } : entry))
    },
  }
}
