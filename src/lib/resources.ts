import { MAX_LEVEL, SKILL_LEVELS } from './skills'

export const RESOURCE_DAY_MS = 24 * 60 * 60 * 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
export const MAX_RESOURCE_QUANTITY = Number.MAX_SAFE_INTEGER
export const RESOURCE_CATEGORIES = ['뼈', '갈비뼈', '뼈기둥', '머리뼈', '진액', '열매', '통나무', '나무가지', '기타'] as const
export const RESOURCE_LEVELS: readonly number[] = [0, 45, 50, 55, MAX_LEVEL]

export interface ResourceCategory { name: string; disabled?: boolean }

export type RequestStatus = 'requested' | 'completed' | 'cancelled'

export interface ResourceInput {
  name: string
  category: string
  minLevel: number
  quantity: number | null
  requester: string
}

export interface ResourceRequest extends ResourceInput {
  id: string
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
  const name = input.name.trim()
  const category = input.category.trim()
  const requester = input.requester.trim()
  const { quantity, minLevel } = input
  if (Array.from(name).length > 40) {
    throw invalidResource('자원 이름은 40자까지 입력할 수 있습니다.')
  }
  for (const [value, label, limit] of [[category, '자원 종류', 24], [requester, '요청자', 24]] as const) {
    if (!value || Array.from(value).length > limit) {
      throw invalidResource(`${label} 항목은 1~${limit}자로 입력해 주세요.`)
    }
  }
  if (quantity !== null) assertResourceQuantity(quantity)
  if (!RESOURCE_LEVELS.includes(minLevel)) throw invalidResource('희망 레벨을 목록에서 선택해 주세요.')
  return { name, category, requester, quantity, minLevel }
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

export function validateNewResourceCategory(value: string) {
  const name = validateResourceCategoryName(value)
  if (isDefaultResourceCategory(name)) throw { code: 'resource-category-exists' }
  return name
}

export function isDefaultResourceCategory(name: string) {
  return RESOURCE_CATEGORIES.some((category) => category === name)
}

export function resourceCategoryId(name: string) {
  return `type:${name.toLowerCase().replaceAll('%', '%25').replaceAll('/', '%2F')}`
}

export function activeResourceCategories(entries: ResourceCategory[]) {
  const active = new Map<string, string>(RESOURCE_CATEGORIES.map((name) => [resourceCategoryId(name), name]))
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  for (const { name, disabled } of sorted) {
    const id = resourceCategoryId(name)
    if (disabled) active.delete(id)
    else active.set(id, name)
  }
  return [...active.values()]
}

export function assertActiveCategory(name: string, entry?: ResourceCategory) {
  if (entry ? entry.disabled || entry.name !== name : !isDefaultResourceCategory(name)) {
    throw { code: 'resource-category-missing' }
  }
}

export function assertCategoryRename(from: string, to: string, source?: ResourceCategory, target?: ResourceCategory) {
  assertActiveCategory(from, source)
  if (resourceCategoryId(from) === resourceCategoryId(to)) return
  if (target ? !target.disabled : isDefaultResourceCategory(to)) throw { code: 'resource-category-exists' }
}

export function readResourceLevel(value: unknown) {
  return typeof value === 'number' && SKILL_LEVELS.includes(value) ? value : 0
}

export function formatResourceLevel(level: number, compact = false) {
  if (level === 0) return '레벨 무관'
  if (level === MAX_LEVEL) return compact ? `Lv.${level}` : `${level}레벨`
  return compact ? `Lv.${level} 이상` : `${level}레벨 이상`
}
