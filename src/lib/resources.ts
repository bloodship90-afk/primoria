import { MAX_LEVEL, SKILL_LEVELS } from './skills'

export const RESOURCE_DAY_MS = 24 * 60 * 60 * 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
export const MAX_RESOURCE_QUANTITY = Number.MAX_SAFE_INTEGER
export const RESOURCE_NOTE_LIMIT = 100
export const OTHER_RESOURCE_CATEGORY = '기타'
export const RESOURCE_GROUP_NAMES = { gathering: '채집', butchery: '도축', materials: '부재료' } as const
export type ResourceGroup = keyof typeof RESOURCE_GROUP_NAMES
export const RESOURCE_GROUPS = Object.keys(RESOURCE_GROUP_NAMES) as ResourceGroup[]
const DEFAULT_CATEGORIES: Record<ResourceGroup, readonly string[]> = {
  gathering: ['통나무', '나무가지', '열매', '잎', '줄기', '섬유', '광물', '보석', '진액', '버섯', '진흙', '덩굴'],
  butchery: ['다리뼈', '큰다리뼈', '갈비뼈', '머리뼈', '이빨', '상아', '깃털', '가죽', '고기', '힘줄', '갑주', '골판', '뼈', '뼈기둥'],
  materials: ['금속못', '못', '숯', '건조가죽끈', '접착부속품', '금속막대', '금속부속품', OTHER_RESOURCE_CATEGORY],
}
export const RESOURCE_CATEGORIES = RESOURCE_GROUPS.flatMap((group) => DEFAULT_CATEGORIES[group])
export const RESOURCE_LEVELS: readonly number[] = [0, 45, 50, 55, MAX_LEVEL]

export interface ResourceOption { name: string; group: ResourceGroup }
export type ResourceCategory = Omit<ResourceOption, 'group'> & { group?: ResourceGroup; disabled?: boolean }

export type RequestStatus = 'requested' | 'completed' | 'cancelled'

export interface ResourceDetails {
  name: string
  category: string
  group?: ResourceGroup
  note?: string
  minLevel: number
  quantity: number | null
}

export interface ResourceInput extends ResourceDetails {
  requester: string
}

export interface ResourceRequest extends ResourceInput {
  id: string
  requesterId?: string
  status: RequestStatus
  createdAt: number
  completedAt?: number
  deliveredQuantity: number
  deliveries: Record<string, { nickname: string; quantity: number }>
}

export function resourceDayStart(now = Date.now()) {
  return Math.floor((now + KST_OFFSET_MS) / RESOURCE_DAY_MS) * RESOURCE_DAY_MS - KST_OFFSET_MS
}

export function validateResource(input: ResourceInput): ResourceInput {
  const requester = input.requester.trim()
  if (!requester || Array.from(requester).length > 24) throw invalidResource('요청자 항목은 1~24자로 입력해 주세요.')
  return { ...validateResourceDetails(input), requester }
}

export function validateResourceDetails(input: ResourceDetails, previous?: ResourceRequest): ResourceDetails {
  const name = input.name.trim()
  const category = input.category.trim()
  const note = input.note?.trim() ?? ''
  const { quantity, minLevel, group } = input
  if (Array.from(name).length > 40) {
    throw invalidResource('자원 이름은 40자까지 입력할 수 있습니다.')
  }
  if (!category || Array.from(category).length > 24) throw invalidResource('자원 종류 항목은 1~24자로 입력해 주세요.')
  if (/[\r\n\u2028\u2029]/.test(input.note ?? '') || Array.from(note).length > RESOURCE_NOTE_LIMIT) {
    throw invalidResource(`부가설명은 한 줄로 ${RESOURCE_NOTE_LIMIT}자까지 입력할 수 있습니다.`)
  }
  if (quantity !== null) assertResourceQuantity(quantity)
  if (minLevel !== previous?.minLevel && !RESOURCE_LEVELS.includes(minLevel)) throw invalidResource('희망 레벨을 목록에서 선택해 주세요.')
  return { name, category, quantity, minLevel, ...(note ? { note } : {}),
    ...(group !== undefined && category === OTHER_RESOURCE_CATEGORY ? { group: validateResourceGroup(group) } : {}) }
}

export function resourceEditStatus(current: ResourceRequest, expected: ResourceRequest, quantity: number | null): RequestStatus {
  if (current.status === 'cancelled') throw { code: 'resource-closed' }
  if (current.name !== expected.name || current.category !== expected.category || current.group !== expected.group
    || current.note !== expected.note || current.minLevel !== expected.minLevel || current.quantity !== expected.quantity) {
    throw { code: 'resource-edit-conflict' }
  }
  return quantity === current.quantity ? current.status : resourceStatus('requested', quantity, current.deliveredQuantity)
}

export function assertResourceQuantity(quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_RESOURCE_QUANTITY) {
    throw invalidResource('수량은 1 이상의 정수로 입력해 주세요.')
  }
}

export function resourceStatus(status: RequestStatus, goal: number | null, total: number): RequestStatus {
  return status === 'requested' && goal !== null && total >= goal ? 'completed' : status
}

export function isResourceVisible(item: ResourceRequest, day: number) {
  if (item.status === 'cancelled' || item.createdAt >= day + RESOURCE_DAY_MS) return false
  if (item.status === 'requested') return true
  const completed = item.completedAt ?? item.createdAt
  return completed >= day && completed < day + RESOURCE_DAY_MS
}

export function applyResourceDelivery(item: ResourceRequest, uid: string, nickname: string, quantity: number) {
  assertResourceQuantity(quantity)
  if (item.status === 'cancelled') throw { code: 'resource-closed' }
  const total = item.deliveredQuantity + quantity
  if (!Number.isSafeInteger(total)) throw invalidResource('누적 납품 수량이 기록 한도를 초과합니다.')
  const previous = Object.hasOwn(item.deliveries, uid) ? item.deliveries[uid].quantity : 0
  return {
    deliveredQuantity: total,
    deliveries: { ...item.deliveries, [uid]: { nickname, quantity: previous + quantity } },
    status: resourceStatus(item.status, item.quantity, total),
  }
}

function invalidResource(message: string) {
  return Object.assign(new Error(message), { code: 'invalid-resource' })
}

export function validateResourceCategoryName(value: string, label = '자원 종류') {
  const name = value.trim().normalize('NFC')
  if (!name || Array.from(name).length > 24) throw invalidResource(`${label}는 1~24자로 입력해 주세요.`)
  return name
}

export function isResourceGroup(value: unknown): value is ResourceGroup {
  return typeof value === 'string' && Object.hasOwn(RESOURCE_GROUP_NAMES, value)
}

export function validateResourceGroup(value: ResourceGroup) {
  if (!isResourceGroup(value)) throw invalidResource('자원 분류를 목록에서 선택해 주세요.')
  return value
}

export function resourceCategoryGroup(name: string, entry?: ResourceCategory): ResourceGroup {
  return (isResourceGroup(entry?.group) ? entry.group : undefined)
    ?? RESOURCE_GROUPS.find((group) => DEFAULT_CATEGORIES[group].includes(name)) ?? 'materials'
}

export function resourceCategoryId(name: string) {
  return `type:${name.toLowerCase().replaceAll('%', '%25').replaceAll('/', '%2F')}`
}

export function activeResourceCategories(entries: ResourceCategory[]) {
  const active = new Map<string, ResourceOption>(RESOURCE_CATEGORIES.map((name) => [resourceCategoryId(name), { name, group: resourceCategoryGroup(name) }]))
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  for (const entry of sorted) {
    const { name, disabled } = entry
    const id = resourceCategoryId(name)
    if (disabled) active.delete(id)
    else active.set(id, { name, group: resourceCategoryGroup(name, entry) })
  }
  return [...active.values()]
}

export function assertActiveCategory(name: string, entry?: ResourceCategory) {
  if (entry ? entry.disabled || entry.name !== name : !RESOURCE_CATEGORIES.includes(name)) {
    throw { code: 'resource-category-missing' }
  }
}

export function assertAvailableCategory(name: string, entry?: ResourceCategory) {
  if (entry ? !entry.disabled : RESOURCE_CATEGORIES.includes(name)) throw { code: 'resource-category-exists' }
}

export function assertCategoryRename(from: string, to: string, source?: ResourceCategory, target?: ResourceCategory) {
  assertActiveCategory(from, source)
  if (resourceCategoryId(from) === resourceCategoryId(to)) return
  assertAvailableCategory(to, target)
}

export function readResourceLevel(value: unknown) {
  return typeof value === 'number' && SKILL_LEVELS.includes(value) ? value : 0
}

export function formatResourceLevel(level: number, compact = false) {
  if (level === 0) return '레벨 무관'
  if (level === MAX_LEVEL) return compact ? `Lv.${level}` : `${level}레벨`
  return compact ? `Lv.${level} 이상` : `${level}레벨 이상`
}
