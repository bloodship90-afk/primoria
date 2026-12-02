import { assertResourceQuantity, resourceCategoryId, validateResourceCategoryName } from './resources'
import type { SkillId } from './skills'

export const WEAPON_TOOL_SKILL = 'weapon-toolcraft'
export const CRAFT_SKILLS = [WEAPON_TOOL_SKILL, 'tailoring', 'construction', 'cooking', 'farming'] as const satisfies readonly SkillId[]
export type CraftSkill = typeof CRAFT_SKILLS[number]
export const CRAFT_BRANCH_NAMES = { weapon: '무기', tool: '도구' } as const
export type CraftBranch = keyof typeof CRAFT_BRANCH_NAMES
export const CRAFT_BRANCHES = Object.keys(CRAFT_BRANCH_NAMES) as CraftBranch[]
export const DEFAULT_CRAFT_CATEGORY = '기타'
export const CRAFT_ITEM_LIMIT = 40

export interface CraftScope {
  skillId: CraftSkill
  branch?: CraftBranch
}
interface SavedCraftScope extends Omit<CraftScope, 'skillId'> { skillId: CraftSkill | 'processing' }

export interface CraftCategory extends SavedCraftScope {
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
export interface CraftRequest extends SavedCraftScope, Omit<CraftInput, keyof CraftScope> {
  id: string
  createdAt: number
  completion?: { at: number; by: string }
}

export function isCraftSkill(id: unknown): id is CraftSkill {
  return CRAFT_SKILLS.some((skill) => skill === id)
}

export function craftCategoryId({ skillId, branch }: SavedCraftScope, name: string) {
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
  if (branch !== undefined) throw { code: 'invalid-craft-branch' }
  return { skillId }
}

export function validateCraftCategory(scope: CraftScope, input: string): CraftScope & { name: string } {
  const validScope = validateCraftScope(scope)
  const name = validateResourceCategoryName(input, '제작 종류')
  if (name === DEFAULT_CRAFT_CATEGORY) throw { code: 'craft-category-exists' }
  return { ...validScope, name }
}

export function validateCraftRequest(input: CraftInput): CraftInput {
  const scope = validateCraftScope(input)
  const name = input.name.trim()
  if (!name || Array.from(name).length > CRAFT_ITEM_LIMIT) throw { code: 'invalid-craft' }
  const category = validateResourceCategoryName(input.category, '제작 종류')
  assertResourceQuantity(input.quantity)
  return { ...scope, name, category, quantity: input.quantity, requester: input.requester }
}
