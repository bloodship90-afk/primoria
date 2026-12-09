import { useEffect, useRef, useState, type ReactNode } from 'react'
import { applyChange, type Change, type Profile } from './lib/model'
import { createSaveQueue, type SaveStatus } from './lib/saves'
import { describeError, type AccessRole, type Store } from './lib/store'
import { MemberBoard, NicknameForm } from './screens'
import { SkillBoard } from './skill-screens'
import { isCraftSkill, type CraftSkill } from './lib/craft'
import { craftJobHeadingId, CraftRequestNotice, useCraftFeed } from './craft-board'
import { Dashboard } from './dashboard'
import { IslandBoard } from './island-board'
import { Brand, Icon, type IconName } from './ui'

const NAV = [
  { id: 'dashboard', title: '대시보드', short: '홈', icon: 'dashboard' },
  { id: 'skills', title: '내 정보', short: '내 정보', icon: 'skills' },
  { id: 'islands', title: '불안정 섬', short: '불안정 섬', icon: 'compass' },
  { id: 'members', title: '부족원 현황', short: '부족원', icon: 'members' },
  { id: 'stats', title: '부족 통계', short: '통계', icon: 'stats' },
] as const
type Tab = typeof NAV[number]['id'] | 'admin' | 'profile'

function Gate({ demo, children }: { demo: boolean; children: ReactNode }) {
  return (
    <div className="gate">
      <header className="gate-header"><Brand />{demo && <span className="demo-label">로컬 데모</span>}</header>
      <main className="gate-layout">
        <div className="gate-art" aria-hidden="true" />
        <section className="gate-content">{children}</section>
      </main>
    </div>
  )
}

function WorkspaceFrame({ demo, profile, admin, tab, navigate, feedback, craftNotice, children }: {
  demo: boolean
  profile: Profile
  admin: boolean
  tab: Tab
  navigate: (tab: Tab) => void
  feedback: ReactNode
  craftNotice: ReactNode
  children: ReactNode
}) {
  const title = NAV.find((item) => item.id === tab)?.title ?? (tab === 'admin' ? '관리자' : '계정 설정')

  function navItem(id: Tab, label: string, icon: IconName, short?: string) {
    return <button key={id} type="button" className="menu-item" aria-label={label}
      aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}>
      <Icon name={icon} />{short ?? label}
    </button>
  }

  return <div className="workspace-frame">
    <aside className="sidebar">
      <Brand />
      <nav className="sidebar-menu" aria-label="주 메뉴">
        {NAV.map(({ id, title, icon }) => navItem(id, title, icon))}
        {admin && navItem('admin', '관리자', 'admin')}
      </nav>
      <button className="sidebar-account" type="button" aria-label="계정 설정"
        aria-current={tab === 'profile' ? 'page' : undefined} onClick={() => navigate('profile')}>
        <span className="avatar"><Icon name="profile" /></span>
        <span className="sidebar-identity"><strong>{profile.nickname}</strong><small>계정 설정</small></span>
        <Icon name="chevron" />
      </button>
    </aside>
    <div className="workspace-body">
      <div className="workspace-top">
        <header className="workspace-bar">
          <div className="mobile-brand"><Brand /></div>
          <div className="workspace-path"><span>부족 관리</span><Icon name="chevron" /><strong>{title}</strong></div>
          <div className="workspace-actions">
            {demo && <span className="demo-label">로컬 데모</span>}
            {feedback}
            {admin && <button type="button" className="button icon-button mobile-account" aria-label="관리자"
              aria-current={tab === 'admin' ? 'page' : undefined} onClick={() => navigate('admin')}><Icon name="admin" /></button>}
            <button type="button" className="button icon-button mobile-account" aria-label="계정 설정"
              aria-current={tab === 'profile' ? 'page' : undefined} onClick={() => navigate('profile')}><Icon name="profile" /></button>
          </div>
        </header>
        {craftNotice}
      </div>
      {children}
    </div>
    <nav className="bottom-nav" aria-label="주 메뉴">
      {NAV.map(({ id, title, icon, short }) => navItem(id, title, icon, short))}
    </nav>
  </div>
}

export function App({ store, demo, startupError }: { store: Store | null; demo: boolean; startupError: string }) {
  return store ? <AuthGate store={store} demo={demo} /> : <Gate demo={demo}>
    <h1>서비스 설정이 필요합니다</h1><p role="alert">{startupError}</p>
  </Gate>
}

function AuthGate({ store, demo }: { store: Store; demo: boolean }) {
  const [uid, setUid] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [authFailed, setAuthFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => store.watchAuth((user) => {
    setUid(user)
    setError('')
    setAuthFailed(false)
  }, (cause) => {
    setUid(undefined)
    setAuthFailed(true)
    setError(describeError(cause, '로그인 상태를 확인할 수 없습니다.'))
  }), [store])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  async function login() {
    if (!demo && !navigator.onLine) {
      setError('인터넷 연결을 확인하고 다시 시도해 주세요.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await store.login()
    } catch (error) {
      setError(describeError(error, demo ? '데모 저장소를 열 수 없습니다.' : 'Google 로그인에 실패했습니다. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  if (uid) return <ProfileGate key={uid} store={store} uid={uid} online={demo || online} demo={demo} />
  return (
    <Gate demo={demo}>
      {uid === undefined ? (
        authFailed ? <>
          <h1>로그인 확인 실패</h1>
          <p className="error-text" role="alert">{error}</p>
          <button className="button primary" onClick={() => location.reload()}>다시 확인</button>
        </> : <p role="status">로그인 상태를 확인하는 중…</p>
      ) : <>
        <h1>부족 기록에 접속</h1>
        <p className="muted">부족원의 스킬 레벨을 확인하고 오늘 필요한 자원을 공유하세요.</p>
        <button className={`button ${demo ? 'primary' : 'google-button'}`} type="button"
          onClick={() => void login()} disabled={busy}>
          {busy ? '로그인 중…' : demo ? '데모로 시작' : 'Google로 로그인'}
        </button>
        {error && <p className="error-text" role="alert">{error}</p>}
        {demo && <p className="small muted browser-help">가상 부족원과 기록을 이 브라우저에서만 사용합니다.</p>}
        {!demo && <p className="small muted browser-help">
          단톡방에서 연 화면에서 로그인이 안 되면 주소를 복사해 Chrome이나 Safari에서 열어 주세요.
        </p>}
      </>}
    </Gate>
  )
}

type ProfileLoad =
  | { state: 'loading' }
  | { state: 'error'; error: string }
  | { state: 'ready'; profile: Profile | null }

function ProfileGate({ store, uid, online, demo }: { store: Store; uid: string; online: boolean; demo: boolean }) {
  const [load, setLoad] = useState<ProfileLoad>({ state: 'loading' })
  const [revision, setRevision] = useState(0)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let active = true
    void store.readProfile(uid).then(
      (profile) => { if (active) setLoad({ state: 'ready', profile }) },
      (error) => {
        if (active) setLoad({ state: 'error', error: describeError(error, '내 프로필을 불러올 수 없습니다.') })
      },
    )
    return () => { active = false }
  }, [store, uid, revision])

  async function logout() {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await store.logout()
    } catch (error) {
      setLogoutError(describeError(error, '로그아웃할 수 없습니다. 다시 시도해 주세요.'))
      setLoggingOut(false)
    }
  }

  if (load.state === 'ready' && load.profile) return (
    <ProfileReady store={store} uid={uid} initial={load.profile} online={online} demo={demo}
      logout={logout} loggingOut={loggingOut} logoutError={logoutError}
      onOwnDeleted={() => setLoad({ state: 'ready', profile: null })} />
  )

  return (
    <Gate demo={demo}>
      {!online && <p className="notice caution" role="status">오프라인 상태입니다. 인터넷 연결을 확인해 주세요.</p>}
      {load.state === 'loading' && <p role="status">내 프로필을 확인하는 중…</p>}
      {load.state === 'error' && <>
        <h1>프로필 확인 실패</h1>
        <p className="error-text" role="alert">{load.error}</p>
        <button className="button primary" onClick={() => {
          setLoad({ state: 'loading' })
          setRevision((value) => value + 1)
        }}>다시 확인</button>
      </>}
      {load.state === 'ready' && <>
        <h1>게임 닉네임을 알려주세요</h1>
        <p className="muted">부족원 현황에 표시되는 이름입니다. 내 정보에서 바꿀 수 있습니다.</p>
        <NicknameForm label="저장하고 시작" onSave={async (nickname) => {
          if (!online) throw { code: 'unavailable' }
          const profile = await store.createProfile(uid, nickname)
          setLoad({ state: 'ready', profile })
        }} />
      </>}
      {logoutError && <p className="error-text" role="alert">{logoutError}</p>}
      <button className="button plain" type="button" onClick={() => void logout()} disabled={loggingOut}>
        {loggingOut ? '로그아웃 중…' : '로그아웃'}
      </button>
    </Gate>
  )
}

function ProfileReady({ store, uid, initial, online, demo, onOwnDeleted, logout, loggingOut, logoutError }: {
  store: Store
  uid: string
  initial: Profile
  online: boolean
  demo: boolean
  onOwnDeleted: () => void
  logout: () => Promise<void>
  loggingOut: boolean
  logoutError: string
}) {
  const [tab, setTab] = useState<Tab>(() => new URLSearchParams(window.location.search).get('share') === 'skills' ? 'skills' : 'dashboard')
  const [profile, setProfile] = useState(initial)
  const [status, setStatus] = useState<SaveStatus>({ state: 'idle' })
  const [access, setAccess] = useState<{ role: AccessRole; error: string }>({ role: 'member', error: '' })
  const [accessRevision, setAccessRevision] = useState(0)
  const [jumpToCraft, setJumpToCraft] = useState<CraftSkill | null>(null)
  const craftFeed = useCraftFeed(store)
  const mainSkill = profile.skills?.mainSkillId
  const craftSkill = isCraftSkill(mainSkill) ? mainSkill : null
  const alertedSkills = [...new Set([craftSkill, ...(profile.skills?.secondarySkillIds ?? [])].filter(isCraftSkill))]
  const onlineRef = useRef(online)
  const queue = useRef<ReturnType<typeof createSaveQueue> | null>(null)
  const main = useRef<HTMLElement>(null)
  const unsaved = status.state === 'saving' || status.state === 'error'

  useEffect(() => {
    const saveQueue = createSaveQueue((change) => {
      if (!onlineRef.current) return Promise.reject({ code: 'unavailable' })
      return store.saveChange(uid, change)
    }, setStatus)
    queue.current = saveQueue
    return () => saveQueue.dispose()
  }, [store, uid])

  useEffect(() => { onlineRef.current = online }, [online])

  useEffect(() => {
    if (!jumpToCraft || tab !== 'dashboard') return
    const heading = document.getElementById(craftJobHeadingId(jumpToCraft))
    if (heading) {
      const group = heading.closest('details')
      if (group) group.open = true
      heading.focus({ preventScroll: true })
      const headerBottom = document.querySelector('.workspace-top')?.getBoundingClientRect().bottom ?? 0
      window.scrollBy({ top: heading.getBoundingClientRect().top - headerBottom - 8 })
    }
    setJumpToCraft(null)
  }, [jumpToCraft, tab])

  useEffect(() => store.watchRole(uid,
    (role) => setAccess({ role, error: '' }),
    (error) => setAccess({ role: 'member', error: describeError(error, '관리 권한을 확인할 수 없습니다.') }),
  ), [store, uid, accessRevision])

  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  function changeProfile(change: Change) {
    if (!queue.current) return
    setProfile((current) => applyChange(current, change))
    queue.current.enqueue(change)
  }

  function navigate(next: Tab) {
    setTab(next)
    if (next !== tab) {
      main.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }

  const saveStatus = status.state !== 'error' && <SaveState status={status.state} />
  const retry = () => queue.current?.retry()
  const admin = access.role !== 'member'

  return (
    <WorkspaceFrame demo={demo} profile={profile} admin={admin} tab={tab} navigate={navigate} feedback={saveStatus}
      craftNotice={alertedSkills.map((skill) => <CraftRequestNotice key={`${uid}:${skill}`} uid={uid} skill={skill} secondary={skill !== craftSkill}
        requests={craftFeed.requests} onView={() => { navigate('dashboard'); setJumpToCraft(skill) }} />)}>
      <main ref={main} className="container workspace" tabIndex={-1}>
        {!online && <p className="notice caution" role="status">오프라인 상태입니다. 연결을 복구한 뒤 저장을 확인해 주세요.</p>}
        {status.state === 'error' && <SaveError error={status.error} retry={retry} online={online} />}
        {tab === 'dashboard' && <Dashboard uid={uid} profile={profile} store={store} online={online} role={access.role}
          craftSkill={craftSkill} craftFeed={craftFeed} />}
        {tab === 'skills' && <SkillBoard profile={profile} onChange={changeProfile}
          feedback={status.state === 'error' ? <SaveError error={status.error} retry={retry} online={online} /> : saveStatus} />}
        {tab === 'islands' && <IslandBoard store={store} />}
        {(tab === 'members' || tab === 'stats' || tab === 'admin') && <MemberBoard view={tab} store={store} uid={uid}
          online={online} admin={admin} owner={access.role === 'owner'} adminError={access.error} saving={status.state === 'saving'}
          refreshAccess={() => setAccessRevision((value) => value + 1)} onOpenStats={() => navigate('stats')}
          onOwnDeleted={onOwnDeleted} />}
        {tab === 'profile' && <>
          <div className="page-heading"><div><h1>계정 설정</h1><p>부족원 명부에 표시되는 닉네임과 기기 로그인을 관리합니다.</p></div></div>
          <div className="profile-layout">
            <section className="panel profile-panel" aria-labelledby="nickname-heading">
              <h2 id="nickname-heading">닉네임 변경</h2>
              <NicknameForm initial={profile.nickname} label="닉네임 저장"
                onSave={(nickname) => changeProfile({ type: 'nickname', nickname })} />
            </section>
            <section className="panel profile-panel" aria-labelledby="account-heading">
              <h2 id="account-heading">계정</h2>
              {logoutError && <p className="error-text" role="alert">{logoutError}</p>}
              <button className="button secondary" type="button" disabled={loggingOut} onClick={() => {
                if (unsaved && !window.confirm('저장 확인을 받지 못한 변경사항이 있습니다. 로그아웃할까요?')) return
                void logout()
              }}>{loggingOut ? '로그아웃 중…' : '로그아웃'}</button>
            </section>
          </div>
        </>}
      </main>
    </WorkspaceFrame>
  )
}

function SaveState({ status }: { status: 'idle' | 'saving' | 'saved' }) {
  return <p className="save-status" role="status" data-state={status}>
    <span aria-hidden="true" />
    {status === 'saving' ? '저장 중…' : status === 'saved' ? '저장 완료' : '자동 저장'}
  </p>
}

function SaveError({ error, retry, online }: { error: unknown; retry: () => void; online: boolean }) {
  return <div className="notice danger save-error">
    <p role="alert"><strong>저장 실패</strong> {describeError(error, '변경사항을 저장할 수 없습니다.')}</p>
    <button className="button secondary compact" onClick={retry} disabled={!online}>다시 저장</button>
  </div>
}
