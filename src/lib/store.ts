import { MAX_RESISTANCE_LEVEL, MAX_VILLAGE_LEVEL, NOTICE_LIMIT, NOTICE_TITLE_LIMIT, type Change, type Member, type Notice, type Profile } from './model'
import type { CraftCategory, CraftInput, CraftRequest, CraftScope } from './craft'
import type { ResourceDetails, ResourceGroup, ResourceInput, ResourceOption, ResourceRequest } from './resources'

export interface ProfileStore {
  readProfile(uid: string): Promise<Profile | null>
  createProfile(uid: string, nickname: string): Promise<Profile>
  saveChange(uid: string, change: Change): Promise<void>
  listMembers(): Promise<Member[]>
  watchMembers(onData: (members: Member[]) => void, onError: (error: unknown) => void): () => void
  deleteMember(uid: string): Promise<void>
}

export type AccessRole = 'owner' | 'staff' | 'member'

export interface AccessStore {
  watchRole(uid: string, onData: (role: AccessRole) => void, onError: (error: unknown) => void): () => void
  watchStaff(onData: (uids: string[]) => void, onError: (error: unknown) => void): () => void
  setStaff(uid: string, enabled: boolean): Promise<void>
}

export interface NoticeStore {
  watchNotice(onData: (notice: Notice | null) => void, onError: (error: unknown) => void): () => void
  saveNotice(notice: Notice, expected: Notice | null): Promise<void>
  deleteNotice(expected: Notice): Promise<void>
}

export interface CraftStore {
  watchCraftRequests(onData: (items: CraftRequest[]) => void, onError: (error: unknown) => void): () => void
  watchCraftCategories(onData: (items: CraftCategory[]) => void, onError: (error: unknown) => void): () => void
  addCraftRequest(input: CraftInput): Promise<void>
  completeCraftRequest(id: string, uid: string): Promise<void>
  addCraftCategory(scope: CraftScope, name: string): Promise<CraftCategory>
  renameCraftCategory(scope: CraftScope, from: string, name: string): Promise<CraftCategory>
  moveCraftCategory(scope: CraftScope, expected: string[], name: string, direction: -1 | 1): Promise<void>
}

export interface ResourceStore {
  watchCategories(onData: (items: ResourceOption[]) => void, onError: (error: unknown) => void): () => void
  addCategory(group: ResourceGroup, name: string): Promise<string>
  renameCategory(from: string, name: string, group?: ResourceGroup): Promise<string>
  removeCategory(name: string): Promise<void>
  watchRequests(day: number, onData: (items: ResourceRequest[]) => void, onError: (error: unknown) => void): () => void
  addRequest(input: ResourceInput, uid: string): Promise<void>
  editRequest(expected: ResourceRequest, input: ResourceDetails): Promise<void>
  deliverRequest(id: string, uid: string, quantity: number): Promise<void>
  cancelRequest(id: string): Promise<void>
}

export interface Store extends ProfileStore, ResourceStore, AccessStore, NoticeStore, CraftStore {
  watchAuth(onUser: (uid: string | null) => void, onError: (error: unknown) => void): () => void
  login(): Promise<void>
  logout(): Promise<void>
}

function errorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : ''
}

export function describeError(error: unknown, fallback: string) {
  switch (errorCode(error)) {
    case 'auth/popup-blocked':
      return '로그인 창이 차단되었습니다. 팝업을 허용하고 다시 시도해 주세요.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '로그인 창이 닫혔습니다. 다시 시도해 주세요.'
    case 'auth/unauthorized-domain':
    case 'auth/operation-not-allowed':
      return '이 주소의 Google 로그인 설정을 운영자에게 확인해 주세요.'
    case 'auth/unauthenticated':
    case 'auth/user-disabled':
    case 'auth/user-token-expired':
    case 'auth/invalid-user-token':
    case 'unauthenticated':
      return '로그인 세션이 만료되었습니다. 로그아웃 후 다시 로그인해 주세요.'
    case 'auth/network-request-failed':
    case 'unavailable':
    case 'deadline-exceeded':
      return '연결이 불안정합니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'
    case 'permission-denied':
      return '접근 권한을 확인할 수 없습니다. 다시 로그인하거나 운영자에게 문의해 주세요.'
    case 'not-found':
      return '프로필이 삭제되었을 수 있습니다. 페이지를 새로고침해 확인해 주세요.'
    case 'invalid-skill':
      return '스킬 레벨과 전문 분야 선택을 확인해 주세요.'
    case 'invalid-weapon':
      return '주무기를 목록에서 선택해 주세요.'
    case 'invalid-village-level':
      return `개척도는 0~${MAX_VILLAGE_LEVEL}의 정수만 입력할 수 있습니다.`
    case 'invalid-resistance-level':
      return `저항은 0~${MAX_RESISTANCE_LEVEL}레벨의 정수만 입력할 수 있습니다.`
    case 'invalid-notice':
      return `공지 내용은 1~${NOTICE_LIMIT}자로 입력해 주세요.`
    case 'invalid-notice-title':
      return `공지 제목은 한 줄로 ${NOTICE_TITLE_LIMIT}자까지 입력할 수 있습니다.`
    case 'notice-conflict':
      return '다른 운영진이 공지를 바꿨습니다. 창을 닫고 최신 공지를 확인해 주세요.'
    case 'invalid-resource':
      return error instanceof Error ? error.message : '자원 요청 입력값을 확인해 주세요.'
    case 'resource-closed':
      return '이미 취소된 요청입니다.'
    case 'resource-missing':
      return '자원 요청을 찾을 수 없습니다.'
    case 'resource-edit-conflict':
      return '다른 곳에서 이 요청을 수정했습니다. 창을 닫고 다시 열어 주세요.'
    case 'resource-category-exists':
      return '이미 등록된 자원 종류입니다.'
    case 'resource-category-missing':
      return '등록된 자원 종류를 선택해 주세요.'
    case 'invalid-craft':
      return '제작 직업과 요청 물품명(1~40자)을 확인해 주세요.'
    case 'craft-request-missing':
      return '제작 요청을 찾을 수 없습니다.'
    case 'craft-completion-forbidden':
      return '해당 직업을 주스킬로 설정한 부족원만 완료할 수 있습니다.'
    case 'invalid-craft-branch':
      return '무기/도구 제작에서는 무기 또는 도구를 선택해 주세요.'
    case 'craft-category-exists':
      return '이 직업에 이미 등록된 제작 종류입니다.'
    case 'craft-category-missing':
      return '이 직업에 등록된 제작 종류를 선택해 주세요.'
    case 'craft-category-conflict':
      return '다른 사람이 종류 목록을 바꿨습니다. 최신 목록에서 다시 시도해 주세요.'
    default:
      return fallback
  }
}
