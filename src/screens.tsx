import { useEffect, useId, useState, type FormEvent } from 'react'
import { filterMembers, NICKNAME_LIMIT, validateNickname, WEAPON_NAMES, type Member, type WeaponId } from './lib/model'
import { EMPTY_SKILLS, SKILL_IDS, SKILL_NAMES, summarizeSkills } from './lib/skills'
import { describeError, type Store } from './lib/store'
import { SkillIcon } from './skill-icon'
import { DEFAULT_SKILL_FILTER, MemberDetail, MemberSkillStrip, SkillFilters, TribeSkillStats } from './skill-screens'
import { MemberProgress } from './profile-progress'
import { ResourceCatalog } from './resource-catalog'
import { ChoiceTabs, Icon, Modal } from './ui'

const weaponIds = Object.keys(WEAPON_NAMES) as WeaponId[]
const ADMIN_TABS = { members: '부족원 관리', resources: '자원 종류 관리' } as const

function MemberRosters({ members }: { members: Member[] }) {
  return <div className="member-rosters">
    <section className="panel dashboard-panel specialist-panel" aria-labelledby="specialist-heading">
      <h2 id="specialist-heading"><Icon name="main" /> 스킬별 주스킬 담당자</h2>
      <dl className="specialist-grid">
        {SKILL_IDS.map((id) => {
          const assigned = members.filter(({ skills }) => skills?.mainSkillId === id)
          return <div className="specialist-card" key={id}>
            <dt className="skill-inline"><SkillIcon id={id} role={assigned.length ? 'main' : null} />{SKILL_NAMES[id]}</dt>
            <dd><MemberNames members={assigned} empty="담당자 없음" /></dd>
          </div>
        })}
      </dl>
    </section>
    <section className="panel dashboard-panel specialist-panel" aria-labelledby="weapon-roster-heading">
      <h2 id="weapon-roster-heading"><Icon name="members" /> 부족원 주무기</h2>
      <dl className="weapon-grid">
        {weaponIds.map((id) => <div className="specialist-card" key={id}>
          <dt>{WEAPON_NAMES[id]}</dt>
          <dd><MemberNames members={members.filter((member) => member.primaryWeaponId === id)} empty="없음" /></dd>
        </div>)}
      </dl>
    </section>
  </div>
}

function MemberNames({ members, empty }: { members: Member[]; empty: string }) {
  return members.length ? <ul className="roster-names">{members.map(({ uid, nickname }) => <li key={uid}>{nickname}</li>)}</ul>
    : <span className="small muted">{empty}</span>
}

export function NicknameForm({ initial = '', label, onSave }: {
  initial?: string
  label: string
  onSave: (nickname: string) => void | Promise<void>
}) {
  const id = useId()
  const [input, setInput] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(initial)
  const unchanged = Boolean(initial && input.trim() === saved)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || unchanged) return
    const result = validateNickname(input)
    if (result.error) {
      setError(result.error)
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(result.nickname)
      setSaved(result.nickname)
      setInput(result.nickname)
    } catch (error) {
      setError(describeError(error, '닉네임을 저장할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="nickname-form">
      <label htmlFor={id}>게임 닉네임</label>
      <input
        id={id} type="text" value={input} readOnly={busy} autoComplete="nickname"
        placeholder="게임에서 사용하는 닉네임" aria-required="true" aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
        onChange={(event) => { setInput(event.target.value); setError('') }}
      />
      <p className="small muted" id={`${id}-hint`}>앞뒤 공백을 제외하고 1~{NICKNAME_LIMIT}자</p>
      {error && <p className="error-text" role="alert" id={`${id}-error`}>{error}</p>}
      <button className="button primary" disabled={busy || unchanged}>
        {busy ? '저장 중…' : label}
      </button>
    </form>
  )
}

type DirectoryState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; members: Member[] }

export function MemberBoard({
  view, store, uid, onOwnDeleted, saving, online, admin, owner, adminError, refreshAccess, onOpenStats,
}: {
  view: 'members' | 'stats' | 'admin'
  store: Store
  uid: string
  onOwnDeleted: () => void
  saving: boolean
  online: boolean
  admin: boolean
  owner: boolean
  adminError: string
  refreshAccess: () => void
  onOpenStats: () => void
}) {
  const [state, setState] = useState<DirectoryState>({ status: 'loading' })
  const [adminTab, setAdminTab] = useState<keyof typeof ADMIN_TABS>('members')
  const [revision, setRevision] = useState(0)
  const [search, setSearch] = useState('')
  const [skillFilter, setSkillFilter] = useState(DEFAULT_SKILL_FILTER)
  const [target, setTarget] = useState<Member | null>(null)
  const [detail, setDetail] = useState<Member | null>(null)
  const [deletedName, setDeletedName] = useState('')
  const [staffUids, setStaffUids] = useState<string[] | null>(null)
  const [staffError, setStaffError] = useState('')
  const [staffTarget, setStaffTarget] = useState<{ member: Member; enabled: boolean } | null>(null)
  const waitingForSave = saving && online
  const restricted = view === 'admin' && !admin
  const canManage = view === 'admin' && admin
  const showCatalog = canManage && adminTab === 'resources'
  const canManageStaff = canManage && owner && !showCatalog

  useEffect(() => {
    if (!canManageStaff) return
    return store.watchStaff((uids) => { setStaffUids(uids); setStaffError('') }, (error) => {
      setStaffError(describeError(error, '운영진 명단을 불러오지 못했습니다. 현황을 새로고침해 주세요.'))
    })
  }, [canManageStaff, revision, store])

  useEffect(() => {
    if (waitingForSave || restricted || showCatalog) return
    function showMembers(list: Member[]) {
      setState({ status: 'ready', members: [...list].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko')) })
    }
    function showError(error: unknown) {
      setState({ status: 'error', error: describeError(error, '부족원 현황을 불러올 수 없습니다.') })
    }
    if (view === 'members') return store.watchMembers(showMembers, showError)
    let active = true
    void store.listMembers().then(
      (list) => { if (active) showMembers(list) },
      (error) => { if (active) showError(error) },
    )
    return () => { active = false }
  }, [store, revision, waitingForSave, restricted, showCatalog, view])

  function refresh() {
    setState({ status: 'loading' })
    setDeletedName('')
    setRevision((value) => value + 1)
    if (view !== 'stats') refreshAccess()
  }

  async function deleteTarget(member: Member) {
    if (!canManage) throw { code: 'permission-denied' }
    if (!online) throw { code: 'unavailable' }
    await store.deleteMember(member.uid)
    setTarget(null)
    if (member.uid === uid) {
      onOwnDeleted()
      return
    }
    setDeletedName(member.nickname)
    setState((current) => current.status === 'ready'
      ? { ...current, members: current.members.filter((item) => item.uid !== member.uid) }
      : current)
  }

  const visible = state.status === 'ready' ? filterMembers(state.members, search, skillFilter) : []
  const title = view === 'stats' ? '부족 통계' : view === 'admin' ? '부족원 관리' : '부족원 현황'
  const intro = view === 'stats' ? '스킬별로 배정된 인원과 만렙을 달성한 인원을 비교합니다.'
    : view === 'admin' ? owner ? '부족원 프로필을 관리하고 운영진을 지정하거나 해제할 수 있습니다.' : '부족원 프로필을 확인하고 삭제할 수 있습니다.'
      : '부족원의 스킬 레벨, 빌리지 섬 개척도와 신체 저항을 확인하세요.'
  const directory = (
    <>
      <div className="page-heading">
        <div><h1>{title}</h1><p>{intro}</p></div>
        <div className="heading-actions">
          {view === 'members' && <button className="button secondary" type="button" onClick={onOpenStats}>
            <Icon name="stats" />부족 스킬 통계
          </button>}
          <button className="button secondary" type="button" onClick={refresh} disabled={!restricted && state.status === 'loading'}>
            <Icon name="refresh" />현황 새로고침
          </button>
        </div>
      </div>
      {restricted && <p className="panel empty" role="status">{adminError || '관리자 권한이 필요합니다.'}</p>}
      {!restricted && state.status === 'loading' && <p className="panel empty" role="status">
        {waitingForSave ? '내 변경사항을 저장하는 중…' : '부족원 현황을 불러오는 중…'}
      </p>}
      {!restricted && state.status === 'error' && <p className="notice danger" role="alert">{state.error}</p>}
      {!restricted && state.status === 'ready' && (view === 'stats'
        ? <TribeSkillStats members={state.members} />
        : (
        <>
          {view === 'members' && <MemberRosters members={state.members} />}
          {adminError && <p className="notice danger" role="alert">{adminError}</p>}
          {canManageStaff && staffError && <p className="notice danger" role="alert">{staffError}</p>}
          <div className="panel directory">
            <div className="directory-toolbar">
              <label>닉네임 검색
                <input type="search" placeholder="닉네임 입력" value={search} onChange={(event) => setSearch(event.target.value)} />
              </label>
              <p className="small muted result-count" role="status">전체 {state.members.length}명 · {visible.length}명 표시</p>
            </div>
            <SkillFilters filter={skillFilter} onChange={setSkillFilter} />
            {deletedName && <p className="notice success" role="status">{deletedName}님의 프로필을 삭제했습니다.</p>}
            {!visible.length && <p className="empty">
              {state.members.length ? '검색 조건에 맞는 부족원이 없습니다.' : '등록된 부족원이 없습니다.'}
            </p>}
            <ul className="member-list">
              {visible.map((member) => {
                const { maxCount } = summarizeSkills(member.skills ?? EMPTY_SKILLS)
                const isStaff = staffUids?.includes(member.uid) === true
                const staffAction = isStaff ? '운영진 해제' : '운영진 지정'
                return (
                  <li key={member.uid} className="member-row">
                    <div className="member-row-heading">
                      <div className="member-identity">
                        <span className="avatar">{member.skills?.mainSkillId
                          ? <SkillIcon id={member.skills.mainSkillId} level={member.skills.levels[member.skills.mainSkillId]} role="main" />
                          : <Icon name="profile" />}</span>
                        <div className="member-name">
                          <h2>{member.nickname}</h2>{uid === member.uid && <span className="self">나</span>}
                          {canManageStaff && isStaff && <span className="skill-badge main-badge">운영진</span>}
                        </div>
                      </div>
                      <div className="member-actions">
                        <span className={`skill-badge${maxCount ? ' max-badge' : ''}`}>만렙 {maxCount}</span>
                        <button className="button secondary compact" type="button" onClick={() => setDetail(member)} aria-haspopup="dialog"
                          aria-label={`${member.nickname} 전체 스킬 보기`}>상세 <Icon name="chevron" /></button>
                        {canManageStaff && member.uid !== uid && <button className="button secondary compact" type="button"
                          disabled={!online || staffUids === null || !!staffError} aria-haspopup="dialog"
                          onClick={() => setStaffTarget({ member, enabled: !isStaff })}
                          aria-label={`${member.nickname} ${staffAction}`}>{staffAction}</button>}
                        {canManage && <button type="button" className="button plain compact" disabled={uid === member.uid && saving}
                          onClick={() => setTarget(member)} aria-label={`${member.nickname} 프로필 삭제`}>삭제</button>}
                      </div>
                    </div>
                    <MemberSkillStrip member={member} highlighted={skillFilter.id} />
                    <MemberProgress member={member} />
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      ))}
      {detail && <MemberDetail member={detail} onClose={() => setDetail(null)} />}
      {canManage && target && <ConfirmMemberAction title={`${target.nickname}님의 프로필을 삭제할까요?`}
        description="닉네임과 스킬 정보가 지워집니다. 이 부족원은 같은 Google 계정으로 새 프로필을 만들 수 있습니다."
        label="프로필 삭제" busyLabel="삭제 중…" destructive onClose={() => setTarget(null)} onConfirm={() => deleteTarget(target)} />}
      {canManageStaff && staffTarget && <ConfirmMemberAction
        title={staffTarget.enabled ? `${staffTarget.member.nickname}님을 운영진으로 지정할까요?` : `${staffTarget.member.nickname}님의 운영진 권한을 해제할까요?`}
        description={staffTarget.enabled ? '공지사항, 자원 종류, 부족원 프로필을 관리할 수 있습니다.' : '일반 부족원 권한으로 돌아갑니다.'}
        label={staffTarget.enabled ? '운영진 지정' : '운영진 해제'} onClose={() => setStaffTarget(null)} onConfirm={async () => {
          if (!online) throw { code: 'unavailable' }
          await store.setStaff(staffTarget.member.uid, staffTarget.enabled)
          setStaffTarget(null)
        }} />}
    </>
  )
  return canManage ? <ChoiceTabs label="관리자 메뉴" names={ADMIN_TABS} value={adminTab} onChange={setAdminTab}>
    {showCatalog ? <ResourceCatalog store={store} online={online} /> : directory}
  </ChoiceTabs> : directory
}

function ConfirmMemberAction({ title, description, label, busyLabel = '처리 중…', destructive, onClose, onConfirm }: {
  title: string
  description: string
  label: string
  busyLabel?: string
  destructive?: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await onConfirm()
    } catch (error) {
      setError(describeError(error, `${label} 작업을 완료할 수 없습니다. 다시 시도해 주세요.`))
      setBusy(false)
    }
  }

  return (
    <Modal title={title} onClose={onClose} busy={busy} closeButton={false} description={description}>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose} disabled={busy} autoFocus>취소</button>
        <button type="button" className={`button ${destructive ? 'destructive' : 'primary'}`} onClick={() => void confirm()} disabled={busy}>
          {busy ? busyLabel : label}
        </button>
      </div>
    </Modal>
  )
}
