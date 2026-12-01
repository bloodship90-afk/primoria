import { assertResourceQuantity, resourceCategoryId, validateResourceCategoryName } from './resources'
import type { SkillId } from './skills'

export const CRAFT_SKILLS = ['processing', 'weapon-toolcraft', 'tailoring', 'construction', 'cooking', 'farming'] as const satisfies readonly SkillId[]
export type CraftSkill = typeof CRAFT_SKILLS[number]
export const DEFAULT_CRAFT_CATEGORY = '기타'
export const CRAFT_ITEM_LIMIT = 40

export interface CraftCategory { skillId: CraftSkill; name: string }
export interface CraftInput {
  skillId: CraftSkill
  name: string
  category: string
  quantity: number
  requester: string
}
export interface CraftRequest extends CraftInput { id: string; createdAt: number }

export function isCraftSkill(id: unknown): id is CraftSkill {
  return CRAFT_SKILLS.some((skill) => skill === id)
}

export function craftCategoryId(skillId: CraftSkill, name: string) {
  return `${skillId}:${resourceCategoryId(name)}`
}

export function validateCraftCategory(skillId: CraftSkill, input: string) {
  if (!isCraftSkill(skillId)) throw { code: 'invalid-craft' }
  const name = validateResourceCategoryName(input, '제작 종류')
  if (name === DEFAULT_CRAFT_CATEGORY) throw { code: 'craft-category-exists' }
  return name
}

export function validateCraftRequest(input: CraftInput): CraftInput {
  const name = input.name.trim()
  if (!isCraftSkill(input.skillId) || !name || Array.from(name).length > CRAFT_ITEM_LIMIT) throw { code: 'invalid-craft' }
  const category = validateResourceCategoryName(input.category, '제작 종류')
  assertResourceQuantity(input.quantity)
  return { ...input, name, category }
}
