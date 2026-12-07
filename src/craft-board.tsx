import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  activeCraftCategories, builtInCraftCategories, craftCategoryId, CRAFT_BRANCH_NAMES, CRAFT_BRANCHES, CRAFT_ITEM_LIMIT, CRAFT_SKILLS,
  DEFAULT_CRAFT_CATEGORY, isCurrentCraftRequest, PROCESSING_BRANCHES, PROCESSING_SKILL, supportsCustomCraftCategories, WEAPON_TOOL_SKILL,
  type CraftBranch, type CraftCategory, type CraftRequest, type CraftScope, type CraftSkill,
} from './lib/craft'
import { MAX_RESOURCE_QUANTITY } from './lib/resources'
import { SKILL_NAMES } from './lib/skills'
import { describeError, type CraftStore } from './lib/store'
import { SkillIcon } from './skill-icon'
import { Icon, Modal } from './ui'

function craftRequestTitle(skill: CraftSkill, branch?: CraftBranch) {
  const name = branch ? CRAFT_BRANCH_NAMES[branch] : SKILL_NAMES[skill]
  return skill === PROCESSING_SKILL || name.endsWith(' 제작') ? `${name} 요청` : `${name} 제작 요청`
}

export function craftJobHeadingId(skill: CraftSkill) {
  return `craft-job-${skill}`
}

export function useCraftFeed(store: CraftStore) {
  const [requests, setRequests] = useState<CraftRequest[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => store.watchCraftRequests((items) => { setRequests(items); setError('') },
    (cause) => setError(describeError(cause, '제작 요청을 불러오지 못했습니다.'))), [store, revision])

  return { requests, error, retry: () => { setError(''); setRevision((value) => value + 1) } }
}

export type CraftFeed = ReturnType<typeof useCraftFeed>

function readSeenRequests(key: string): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(stored)) return new Set(stored.filter((id): id is string => typeof id === 'string'))
  } catch {
    // The current session can still dismiss the alert when storage is unavailable.
  }
  return new Set()
}

export function CraftRequestNotice({ uid, skill, secondary, requests, onView }: {
  uid: string; skill: CraftSkill; secondary: boolean; requests: CraftRequest[] | null; onView: () => void
}) {
  const key = `primoria:craft-seen:${uid}:${skill}`
  const [seen, setSeen] = useState(() => readSeenRequests(key))
  const unread = requests?.filter((item) => item.skillId === skill && isCurrentCraftRequest(item) && !item.completion && !seen.has(item.id)) ?? []
  const alert = skill === PROCESSING_SKILL ? '새 가공 요청' : '새 제작 요청'
  const label = secondary ? `${alert} 알림 · 부스킬 ${SKILL_NAMES[skill]}` : `${alert} 알림`

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setSeen(readSeenRequests(key))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  function markSeen() {
    const current = new Set([...seen, ...readSeenRequests(key), ...unread.map((item) => item.id)])
    setSeen(current)
    try { localStorage.setItem(key, JSON.stringify([...current])) } catch { /* Dismissed for this session. */ }
  }

  return unread.length > 0 && <aside className="container craft-incoming" aria-label={label}>
    <div className="craft-incoming-panel">
      <div role="status" className="craft-incoming-message"><Icon name="notice" />
        <span><strong>{alert}</strong> {skill !== PROCESSING_SKILL && `${SKILL_NAMES[skill]} `}{unread.length}건
          {secondary && <> <span className="skill-badge secondary-badge">부스킬</span></>}
        </span>
      </div>
      <div className="craft-incoming-actions">
        <button className="button primary compact" type="button" onClick={() => { markSeen(); onView() }}>작업 요청 보기</button>
        <button className="button icon-button" type="button" aria-label={`${label} 닫기`} onClick={markSeen}><Icon name="close" /></button>
      </div>
    </div>
  </aside>
}

export function CraftBoard({ feed, store, uid, nickname, online, owner, mainSkill, requestMode, onCloseRequest }: {
  feed: CraftFeed
  store: CraftStore
  uid: string
  nickname: string
  online: boolean
  owner: boolean
  mainSkill: CraftSkill | null
  requestMode: 'craft' | 'processing' | null
  onCloseRequest: () => void
}) {
  const { requests, error, retry } = feed
  const active = requests?.filter((item) => !item.completion) ?? []
  const completed = requests?.filter((item) => item.completion)
    .sort((a, b) => (b.completion?.at ?? 0) - (a.completion?.at ?? 0)) ?? []
  const matching = (skill: CraftSkill) => active.filter((item) => item.skillId === skill && isCurrentCraftRequest(item))
  const priorProcessing = active.filter((item) => !isCurrentCraftRequest(item))
  const complete = (id: string) => store.completeCraftRequest(id, uid)
  return <>
    {mainSkill && <section className="panel dashboard-panel craft-board" aria-labelledby={craftJobHeadingId(mainSkill)}>
      <h2 id={craftJobHeadingId(mainSkill)} tabIndex={-1}><SkillIcon id={mainSkill} role="main" /> {craftRequestTitle(mainSkill)}</h2>
      {requests && <CraftJobRequests skill={mainSkill} items={matching(mainSkill)} onComplete={complete} online={online} />}
      {!requests && !error && <p className="small muted" role="status">제작 요청을 불러오는 중…</p>}
      {error && <p className="small muted">아래에서 다시 불러올 수 있습니다.</p>}
    </section>}
    <section className="panel dashboard-panel craft-board" aria-labelledby="craft-heading">
      <h2 id="craft-heading"><Icon name="main" /> {mainSkill ? '다른 직업의 제작 요청' : '직업별 제작 요청'}</h2>
      {error ? <div className="announcement-error">
        <p className="error-text" role="alert">{error}</p>
        <button className="button secondary compact" type="button" onClick={retry}>다시 불러오기</button>
      </div> : requests ? <div className="craft-groups">
        {([PROCESSING_SKILL, ...CRAFT_SKILLS] as const).filter((id) => id !== mainSkill).map((id) => <details key={id} className="craft-group">
          <summary id={craftJobHeadingId(id)}><span><SkillIcon id={id} /> {craftRequestTitle(id)}</span></summary>
          <CraftJobRequests skill={id} items={matching(id)} />
        </details>)}
        {priorProcessing.length > 0 && <details className="craft-group">
          <summary><span><SkillIcon id="processing" /> 이전 가공 요청</span></summary>
          <CraftList items={priorProcessing} />
        </details>}
      </div> : <p className="small muted" role="status">제작 요청을 불러오는 중…</p>}
    </section>
    {requests && <details className="panel dashboard-panel craft-history craft-group">
      <summary><span><Icon name="main" /> 완료한 작업 <small className="muted">{completed.length}건</small></span></summary>
      <CraftList items={completed} empty="완료한 작업이 없습니다." />
    </details>}
    {requestMode && <CraftDialog key={requestMode} mode={requestMode} store={store} nickname={nickname} online={online} owner={owner}
      mainSkill={mainSkill} onClose={onCloseRequest} />}
  </>
}

function CraftJobRequests({ skill, items, onComplete, online }: {
  skill: CraftSkill; items: CraftRequest[]; onComplete?: (id: string) => Promise<void>; online?: boolean
}) {
  if (skill !== WEAPON_TOOL_SKILL && skill !== PROCESSING_SKILL) return <CraftList items={items} onComplete={onComplete} online={online} />
  if (skill === PROCESSING_SKILL && items.length === 0) return <CraftList items={items} empty="등록된 가공 요청이 없습니다." />
  const branches = skill === PROCESSING_SKILL ? PROCESSING_BRANCHES.filter((branch) => items.some((item) => item.branch === branch)) : CRAFT_BRANCHES
  const unclassified = items.filter((item) => !item.branch)
  return <div className="craft-branches">
    {branches.map((branch) => <section key={branch} className="craft-branch" aria-label={`${CRAFT_BRANCH_NAMES[branch]} 요청`}>
      <h3>{CRAFT_BRANCH_NAMES[branch]}</h3>
      <CraftList items={items.filter((item) => item.branch === branch)} onComplete={onComplete} online={online} />
    </section>)}
    {unclassified.length > 0 && <section className="craft-branch craft-legacy" aria-label="분류 전 요청">
      <h3>분류 전 요청</h3>
      <CraftList items={unclassified} onComplete={onComplete} online={online} />
    </section>}
  </div>
}

function CraftList({ items, empty = '등록된 제작 요청이 없습니다.', onComplete, online }: {
  items: CraftRequest[]; empty?: string; onComplete?: (id: string) => Promise<void>; online?: boolean
}) {
  return items.length ? <ul className="craft-list">
    {items.map((item) => <CraftRow key={item.id} item={item} onComplete={onComplete} online={online} />)}
  </ul> : <p className="small muted">{empty}</p>
}

function CraftRow({ item, onComplete, online }: {
  item: CraftRequest; onComplete?: (id: string) => Promise<void>; online?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function finish() {
    if (!onComplete || !online || busy) return
    setBusy(true)
    setError('')
    try { await onComplete(item.id) } catch (cause) {
      setError(describeError(cause, '작업을 완료하지 못했습니다. 다시 시도해 주세요.'))
    } finally { setBusy(false) }
  }

  return <li>
    <strong>{item.name}</strong>
    <span className="skill-badge">{item.category}</span>
    <span className="craft-quantity">{item.quantity.toLocaleString('ko-KR')}개</span>
    <span className="resource-requester"><span className="muted">요청자</span> {item.requester}</span>
    {item.completion && <div className="craft-completion">
      <span>{SKILL_NAMES[item.skillId]}{item.branch ? ` · ${CRAFT_BRANCH_NAMES[item.branch]}` : ''}</span>
      <span><span className="muted">완료자</span> {item.completion.by}</span>
    </div>}
    {onComplete && <div className="craft-complete-actions">
      {error && <p className="error-text" role="alert">{error}</p>}
      <button type="button" className="button secondary compact" disabled={!online || busy} aria-label={`${item.name} 완료`}
        onClick={() => void finish()}>{busy ? '처리 중…' : '완료'}</button>
    </div>}
  </li>
}

function CraftDialog({ mode, store, nickname, online, owner, mainSkill, onClose }: {
  mode: 'craft' | 'processing'; store: CraftStore; nickname: string; online: boolean; owner: boolean; mainSkill: CraftSkill | null; onClose: () => void
}) {
  const processing = mode === 'processing'
  const [skill, setSkill] = useState<CraftSkill | null>(processing ? PROCESSING_SKILL : null)
  const [branch, setBranch] = useState<CraftBranch>()
  const [categories, setCategories] = useState<CraftCategory[]>([])
  const [category, setCategory] = useState(DEFAULT_CRAFT_CATEGORY)
  const [manageCategories, setManageCategories] = useState(false)
  const [categoryEdit, setCategoryEdit] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [catalogRevision, setCatalogRevision] = useState(0)
  const job = useRef<HTMLButtonElement>(null)
  const firstBranch = useRef<HTMLButtonElement>(null)
  const item = useRef<HTMLInputElement>(null)
  const defaultCategory = useRef<HTMLButtonElement>(null)
  const newCategory = useRef<HTMLInputElement>(null)
  const manageBack = useRef<HTMLButtonElement>(null)
  const choosingBranch = (skill === WEAPON_TOOL_SKILL || processing) && !branch
  const scope: CraftScope | null = skill && !choosingBranch ? { skillId: skill, ...(branch ? { branch } : {}) } : null
  const customAllowed = scope !== null && supportsCustomCraftCategories(scope)
  const canManage = customAllowed && (owner || mainSkill === skill)
  const editing = canManage && categoryEdit !== undefined
  const managing = canManage && manageCategories
  const current = scope && customAllowed ? activeCraftCategories(categories, scope) : []
  const builtIn = scope ? builtInCraftCategories(scope) : []
  const options = customAllowed
    ? [...builtIn.filter((name) => name !== DEFAULT_CRAFT_CATEGORY), ...current.map((entry) => entry.name), DEFAULT_CRAFT_CATEGORY]
    : builtIn
  const fixedProcessingOptions = processing && !customAllowed
  const hasSelection = options.includes(category)

  useEffect(() => store.watchCraftCategories((entries) => { setCategories(entries); setCatalogError('') },
    (cause) => setCatalogError(describeError(cause, '제작 종류를 불러오지 못했습니다.'))), [catalogRevision, store])

  useEffect(() => {
    if (editing) newCategory.current?.focus()
    else if (managing) manageBack.current?.focus()
    else if (choosingBranch) firstBranch.current?.focus()
    else if (skill) defaultCategory.current?.focus()
    else job.current?.focus()
  }, [editing, managing, choosingBranch, skill])

  function selectJob(value: CraftSkill | null, nextBranch?: CraftBranch) {
    setError('')
    setManageCategories(false)
    setCategoryEdit(undefined)
    const nextScope: CraftScope | null = value && nextBranch ? { skillId: value, branch: nextBranch } : null
    setCategory(nextScope && !supportsCustomCraftCategories(nextScope)
      ? builtInCraftCategories(nextScope)[0] : DEFAULT_CRAFT_CATEGORY)
    setSkill(value)
    setBranch(nextBranch)
  }

  function closeCategory() {
    setCategoryEdit(undefined)
    setError('')
  }

  function closeManagement() {
    setManageCategories(false)
    setError('')
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!scope || !editing || !online || busy) return
    setBusy(true)
    setError('')
    try {
      const input = newCategory.current?.value ?? ''
      const updated = categoryEdit ? await store.renameCraftCategory(scope, categoryEdit, input) : await store.addCraftCategory(scope, input)
      const affected = [updated.name, ...(categoryEdit ? [categoryEdit] : [])].map((name) => craftCategoryId(scope, name))
      setCategories((items) => [...items.filter((entry) => !affected.includes(craftCategoryId(entry, entry.name))), updated])
      if (categoryEdit === null || category === categoryEdit) setCategory(updated.name)
      closeCategory()
    } catch (cause) {
      setError(describeError(cause, '제작 종류를 저장하지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  async function moveCategory(name: string, direction: -1 | 1) {
    if (!scope || !managing || !online || busy) return
    setBusy(true)
    setError('')
    try {
      await store.moveCraftCategory(scope, current.map((entry) => entry.name), name, direction)
    } catch (cause) {
      setError(describeError(cause, '제작 종류 순서를 바꾸지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!scope || editing || managing || !hasSelection || !online || busy) return
    const form = event.currentTarget
    const quantity = form.elements.namedItem('quantity') as HTMLInputElement
    setBusy(true)
    setError('')
    try {
      await store.addCraftRequest({
        ...scope, name: item.current?.value ?? '', category, requester: nickname,
        quantity: !quantity.validity.badInput && quantity.value === '' ? 1 : quantity.valueAsNumber,
      })
      onClose()
    } catch (cause) {
      setError(describeError(cause, processing ? '가공 요청을 추가하지 못했습니다.' : '제작 요청을 추가하지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  function categoryButtons(names: readonly string[]) {
    const initial = customAllowed ? DEFAULT_CRAFT_CATEGORY : builtIn[0]
    return names.map((name) => <button key={name} ref={name === initial ? defaultCategory : undefined}
      className={`button ${category === name ? 'primary' : 'secondary'}`} type="button"
      aria-pressed={category === name} disabled={busy} onClick={() => { setCategory(name); setError('') }}>{name}</button>)
  }

  return <Modal title={skill ? craftRequestTitle(skill, branch) : '제작 요청'}
    busy={busy} onClose={editing ? closeCategory : managing ? closeManagement : onClose} initialFocus={processing ? firstBranch : job}>
    {!skill ? <div className="craft-chooser" aria-label="제작 직업 선택">
      {CRAFT_SKILLS.map((id, index) => <button key={id} ref={index === 0 ? job : undefined} type="button"
        className="button secondary" onClick={() => selectJob(id)}><SkillIcon id={id} />{SKILL_NAMES[id]}</button>)}
    </div> : choosingBranch ? <>
      <div className="craft-chooser" aria-label={processing ? '가공 분류 선택' : '무기와 도구 분류 선택'}>
        {(processing ? PROCESSING_BRANCHES : CRAFT_BRANCHES).map((value, index) => <button key={value} ref={index === 0 ? firstBranch : undefined}
          type="button" className="button secondary" onClick={() => selectJob(skill, value)}>{CRAFT_BRANCH_NAMES[value]}</button>)}
      </div>
      {!processing && <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={() => selectJob(null)}>직업 다시 선택</button>
      </div>}
    </> : <>
      <form className="nickname-form craft-form" onSubmit={submit} noValidate hidden={editing || managing}>
        <fieldset className="craft-picks">
          <legend>{fixedProcessingOptions ? '가공 방법' : processing ? '가공품 종류' : '제작 종류'}</legend>
          {fixedProcessingOptions ? <>
            <p className="small muted craft-stage-label">기본 작업</p>
            <div className="craft-pick-buttons">{categoryButtons(options.slice(0, 1))}</div>
            <p className="small muted craft-stage-label">후속 가공</p>
            <div className="craft-pick-buttons">{categoryButtons(options.slice(1))}</div>
          </> : <div className="craft-pick-buttons">{categoryButtons(options)}</div>}
          {!hasSelection && <p className="small muted">종류 목록이 변경됐습니다. 다시 선택해 주세요.</p>}
          {canManage && <div className="craft-catalog-actions">
            <button className="button plain" type="button" disabled={!online || busy}
              onClick={() => { setError(''); setCategoryEdit(null) }}>종류 추가</button>
            <button className="button plain" type="button" disabled={!online || busy || current.length === 0}
              onClick={() => { setError(''); setManageCategories(true) }}>종류 관리</button>
          </div>}
        </fieldset>
        {catalogError && customAllowed && <div className="announcement-error">
          <p className="error-text" role="alert">{catalogError}</p>
          <button className="button secondary compact" type="button" onClick={() => setCatalogRevision((value) => value + 1)}>종류 다시 불러오기</button>
        </div>}
        <label>요청 내용<input ref={item} type="text" maxLength={CRAFT_ITEM_LIMIT} required disabled={busy} /></label>
        <label>수량<input name="quantity" type="number" inputMode="numeric" min={1} max={MAX_RESOURCE_QUANTITY}
          step={1} defaultValue={1} disabled={busy} /></label>
        <label>요청자<input type="text" value={nickname} readOnly /></label>
        {error && !editing && !managing && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button secondary" type="button" disabled={busy} onClick={() => selectJob(branch ? skill : null)}>
            {branch ? '분류 다시 선택' : '직업 다시 선택'}
          </button>
          <button className="button primary" type="submit" disabled={busy || !online || !hasSelection}>{busy ? '추가 중…' : processing ? '가공 요청 추가' : '제작 요청 추가'}</button>
        </div>
      </form>
      {managing && !editing && <section className="craft-catalog-editor" aria-label="제작 종류 관리">
        <ol className="craft-catalog-list">
          {current.map(({ name }, index) => <li key={name}>
            <strong>{name}</strong>
            <div className="craft-catalog-actions">
              <button className="button secondary" type="button" aria-label={`${name} 위로 이동`} disabled={busy || !online || index === 0}
                onClick={() => void moveCategory(name, -1)}>↑</button>
              <button className="button secondary" type="button" aria-label={`${name} 아래로 이동`} disabled={busy || !online || index === current.length - 1}
                onClick={() => void moveCategory(name, 1)}>↓</button>
              <button className="button secondary" type="button" aria-label={`${name} 이름 수정`} disabled={busy || !online}
                onClick={() => { setError(''); setCategoryEdit(name) }}>수정</button>
            </div>
          </li>)}
        </ol>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button ref={manageBack} className="button secondary" type="button" onClick={closeManagement} disabled={busy}>종류 관리 닫기</button>
        </div>
      </section>}
      {editing && <form className="nickname-form" onSubmit={saveCategory}>
        <label>{processing ? '가공품 이름' : categoryEdit ? '제작 종류 이름' : '새 제작 종류'}
          <input ref={newCategory} type="text" maxLength={24} defaultValue={categoryEdit ?? ''} required disabled={busy} />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={closeCategory} disabled={busy}>취소</button>
          <button type="submit" className="button primary" disabled={busy || !online}>{busy ? '저장 중…' : categoryEdit ? '종류 수정' : '종류 추가'}</button>
        </div>
      </form>}
    </>}
  </Modal>
}
