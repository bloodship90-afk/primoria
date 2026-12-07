import { assertResourceQuantity, resourceCategoryId, validateResourceCategoryName } from './resources'
import type { SkillId } from './skills'

export const WEAPON_TOOL_SKILL = 'weapon-toolcraft'
export const PROCESSING_SKILL = 'processing'
export const CRAFT_SKILLS = [WEAPON_TOOL_SKILL, 'tailoring', 'construction', 'cooking', 'farming'] as const satisfies readonly SkillId[]
export type CraftSkill = typeof CRAFT_SKILLS[number] | typeof PROCESSING_SKILL
export const PROCESSED_GOODS = 'processed-goods'
export const CRAFT_BRANCH_NAMES = {
  weapon: '무기', tool: '도구', trimming: '다듬기', tanning: '무두질', metalworking: '금속가공', [PROCESSED_GOODS]: '가공품',
} as const
export type CraftBranch = keyof typeof CRAFT_BRANCH_NAMES
export const CRAFT_BRANCHES = ['weapon', 'tool'] as const
export const DEFAULT_CRAFT_CATEGORY = '기타'
export const CRAFT_ITEM_LIMIT = 40
const PROCESSING_OPTIONS = {
  trimming: ['다듬기', '압축가공', '표면가공', '정밀가공', '파편가공'],
  tanning: ['말리기', '섬유무두질', '명반무두질 1', '명반무두질 2', '기름무두질', '유황무두질'],
  metalworking: ['광석 제련', '탈황처리', '열처리', '탄소처리 1', '탄소처리 2', '용암처리'],
  [PROCESSED_GOODS]: ['금속못', '금속막대', '금속연결뭉치', '금속부속품', '숯', '경첩', '판재', '밧줄', '가죽끈', '접착부속품', DEFAULT_CRAFT_CATEGORY],
} as const
export const PROCESSING_BRANCHES = Object.keys(PROCESSING_OPTIONS) as (keyof typeof PROCESSING_OPTIONS)[]

export interface CraftScope {
  skillId: CraftSkill
  branch?: CraftBranch
}
export interface CraftCategory extends CraftScope {
  name: string
  order?: number
  disabled?: boolean
}
export interface CraftInput extends CraftScope {
  name: string
  category: string
  quantity: number
  requester: string
}
export interface CraftRequest extends CraftInput {
  id: string
  createdAt: number
  completion?: { at: number; by: string }
}

export function isCraftSkill(id: unknown): id is CraftSkill {
  return id === PROCESSING_SKILL || CRAFT_SKILLS.some((skill) => skill === id)
}

export function isProcessingBranch(value: unknown): value is keyof typeof PROCESSING_OPTIONS {
  return typeof value === 'string' && Object.hasOwn(PROCESSING_OPTIONS, value)
}

export function isCurrentCraftRequest({ skillId, branch }: CraftScope) {
  return skillId !== PROCESSING_SKILL || isProcessingBranch(branch)
}

export function builtInCraftCategories({ skillId, branch }: CraftScope): readonly string[] {
  return skillId === PROCESSING_SKILL && isProcessingBranch(branch) ? PROCESSING_OPTIONS[branch] : [DEFAULT_CRAFT_CATEGORY]
}

export function supportsCustomCraftCategories({ skillId, branch }: CraftScope) {
  return skillId !== PROCESSING_SKILL || branch === PROCESSED_GOODS
}

export function craftCategoryId({ skillId, branch }: CraftScope, name: string) {
  return `${skillId}:${branch ? `${branch}:` : ''}${resourceCategoryId(name)}`
}

export function activeCraftCategories(items: CraftCategory[], scope: CraftScope) {
  return items.filter((item) => item.skillId === scope.skillId && item.branch === scope.branch && !item.disabled)
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, 'ko'))
}

export function moveCraftName(current: CraftCategory[], expected: string[], name: string, direction: -1 | 1) {
  const names = current.map((entry) => entry.name)
  if (names.length !== expected.length || names.some((entry, index) => entry !== expected[index])) {
    throw { code: 'craft-category-conflict' }
  }
  const from = names.indexOf(name)
  const to = from + direction
  if (from < 0 || to < 0 || to >= names.length) throw { code: 'craft-category-conflict' }
  names[from] = names[to]
  names[to] = name
  return names
}

function validateCraftScope({ skillId, branch }: CraftScope): CraftScope {
  if (!isCraftSkill(skillId)) throw { code: 'invalid-craft' }
  if (skillId === WEAPON_TOOL_SKILL) {
    if (!CRAFT_BRANCHES.some((kind) => kind === branch)) throw { code: 'invalid-craft-branch' }
    return { skillId, branch }
  }
  if (skillId === PROCESSING_SKILL) {
    if (!isProcessingBranch(branch)) throw { code: 'invalid-craft-branch' }
    return { skillId, branch }
  }
  if (branch !== undefined) throw { code: 'invalid-craft-branch' }
  return { skillId }
}

export function validateCraftCategory(scope: CraftScope, input: string): CraftScope & { name: string } {
  const validScope = validateCraftScope(scope)
  if (!supportsCustomCraftCategories(validScope)) throw { code: 'invalid-craft-branch' }
  const name = validateResourceCategoryName(input, '제작 종류')
  if (builtInCraftCategories(validScope).includes(name)) throw { code: 'craft-category-exists' }
  return { ...validScope, name }
}

export function validateCraftRequest(input: CraftInput): CraftInput {
  const scope = validateCraftScope(input)
  const name = input.name.trim()
  if (!name || Array.from(name).length > CRAFT_ITEM_LIMIT) throw { code: 'invalid-craft' }
  const category = validateResourceCategoryName(input.category, '제작 종류')
  if (!supportsCustomCraftCategories(scope) && !builtInCraftCategories(scope).includes(category)) throw { code: 'craft-category-missing' }
  assertResourceQuantity(input.quantity)
  return { ...scope, name, category, quantity: input.quantity, requester: input.requester }
}
