import { NOTICE_LIMIT, type Change, type Member, type Profile } from './model'
import type { RequestStatus, ResourceInput, ResourceRequest } from './resources'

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
  watchNotice(onData: (text: string | null) => void, onError: (error: unknown) => void): () => void
  saveNotice(text: string, expected: string | null): Promise<void>
  deleteNotice(expected: string): Promise<void>
}

export interface ResourceStore {
  watchCategories(onData: (items: string[]) => void, onError: (error: unknown) => void): () => void
  addCategory(name: string): Promise<string>
  renameCategory(from: string, name: string): Promise<string>
  removeCategory(name: string): Promise<void>
  watchRequests(day: number, onData: (items: ResourceRequest[]) => void, onError: (error: unknown) => void): () => void
  addRequest(input: ResourceInput): Promise<void>
  updateRequest(id: string, expected: RequestStatus, next: RequestStatus): Promise<void>
}

export interface Store extends ProfileStore, ResourceStore, AccessStore, NoticeStore {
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
    case 'invalid-notice':
      return `공지 내용은 1~${NOTICE_LIMIT}자로 입력해 주세요.`
    case 'notice-conflict':
      return '다른 운영진이 공지를 바꿨습니다. 창을 닫고 최신 공지를 확인해 주세요.'
    case 'invalid-resource':
      return error instanceof Error ? error.message : '자원 요청 입력값을 확인해 주세요.'
    case 'resource-conflict':
      return '다른 부족원이 요청 상태를 바꿨습니다. 최신 상태에서 다시 시도해 주세요.'
    case 'resource-missing':
      return '자원 요청을 찾을 수 없습니다.'
    case 'resource-category-exists':
      return '이미 등록된 자원 종류입니다.'
    case 'resource-category-missing':
      return '등록된 자원 종류를 선택해 주세요.'
    default:
      return fallback
  }
}
