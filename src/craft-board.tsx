import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  activeCraftCategories, craftCategoryId, CRAFT_BRANCH_NAMES, CRAFT_BRANCHES, CRAFT_ITEM_LIMIT, CRAFT_SKILLS, DEFAULT_CRAFT_CATEGORY, WEAPON_TOOL_SKILL,
  type CraftBranch, type CraftCategory, type CraftRequest, type CraftScope, type CraftSkill,
} from './lib/craft'
import { MAX_RESOURCE_QUANTITY } from './lib/resources'
import { SKILL_NAMES } from './lib/skills'
import { describeError, type CraftStore } from './lib/store'
import { SkillIcon } from './skill-icon'
import { Icon, Modal } from './ui'

function craftRequestTitle(skill: CraftSkill, branch?: CraftBranch) {
  const name = branch ? CRAFT_BRANCH_NAMES[branch] : SKILL_NAMES[skill]
  return name.endsWith(' 제작') ? `${name} 요청` : `${name} 제작 요청`
}

export function CraftBoard({ store, nickname, online, owner, mainSkill, requestOpen, onCloseRequest }: {
  store: CraftStore
  nickname: string
  online: boolean
  owner: boolean
  mainSkill: CraftSkill | null
  requestOpen: boolean
  onCloseRequest: () => void
}) {
  const [requests, setRequests] = useState<CraftRequest[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => store.watchCraftRequests((items) => { setRequests(items); setError('') },
    (cause) => setError(describeError(cause, '제작 요청을 불러오지 못했습니다.'))), [store, revision])

  const matching = (skill: CraftRequest['skillId']) => requests?.filter((item) => item.skillId === skill) ?? []
  const priorProcessing = matching('processing')
  return <>
    {mainSkill && <section className="panel dashboard-panel craft-board" aria-labelledby="own-craft-heading">
      <h2 id="own-craft-heading"><SkillIcon id={mainSkill} role="main" /> {craftRequestTitle(mainSkill)}</h2>
      {requests && <CraftJobRequests skill={mainSkill} items={matching(mainSkill)} />}
      {!requests && !error && <p className="small muted" role="status">제작 요청을 불러오는 중…</p>}
      {error && <p className="small muted">아래에서 다시 불러올 수 있습니다.</p>}
    </section>}
    <section className="panel dashboard-panel craft-board" aria-labelledby="craft-heading">
      <h2 id="craft-heading"><Icon name="main" /> {mainSkill ? '다른 직업의 제작 요청' : '직업별 제작 요청'}</h2>
      {error ? <div className="announcement-error">
        <p className="error-text" role="alert">{error}</p>
        <button className="button secondary compact" type="button" onClick={() => { setError(''); setRevision((value) => value + 1) }}>다시 불러오기</button>
      </div> : requests ? <div className="craft-groups">
        {CRAFT_SKILLS.filter((id) => id !== mainSkill).map((id) => <details key={id} className="craft-group">
          <summary><span><SkillIcon id={id} /> {craftRequestTitle(id)}</span></summary>
          <CraftJobRequests skill={id} items={matching(id)} />
        </details>)}
        {priorProcessing.length > 0 && <details className="craft-group">
          <summary><span><SkillIcon id="processing" /> 이전 가공 요청</span></summary>
          <CraftList items={priorProcessing} />
        </details>}
      </div> : <p className="small muted" role="status">제작 요청을 불러오는 중…</p>}
    </section>
    {requestOpen && <CraftDialog store={store} nickname={nickname} online={online} owner={owner}
      mainSkill={mainSkill} onClose={onCloseRequest} />}
  </>
}

function CraftJobRequests({ skill, items }: { skill: CraftSkill; items: CraftRequest[] }) {
  if (skill !== WEAPON_TOOL_SKILL) return <CraftList items={items} />
  const unclassified = items.filter((item) => !item.branch)
  return <div className="craft-branches">
    {CRAFT_BRANCHES.map((branch) => <section key={branch} className="craft-branch" aria-label={`${CRAFT_BRANCH_NAMES[branch]} 요청`}>
      <h3>{CRAFT_BRANCH_NAMES[branch]}</h3>
      <CraftList items={items.filter((item) => item.branch === branch)} />
    </section>)}
    {unclassified.length > 0 && <section className="craft-branch craft-legacy" aria-label="분류 전 요청">
      <h3>분류 전 요청</h3>
      <CraftList items={unclassified} />
    </section>}
  </div>
}

function CraftList({ items }: { items: CraftRequest[] }) {
  return items.length ? <ul className="craft-list">
    {items.map((item) => <li key={item.id}>
      <strong>{item.name}</strong>
      <span className="skill-badge">{item.category}</span>
      <span className="craft-quantity">{item.quantity.toLocaleString('ko-KR')}개</span>
      <span className="resource-requester"><span className="muted">요청자</span> {item.requester}</span>
    </li>)}
  </ul> : <p className="small muted">등록된 제작 요청이 없습니다.</p>
}

function CraftDialog({ store, nickname, online, owner, mainSkill, onClose }: {
  store: CraftStore; nickname: string; online: boolean; owner: boolean; mainSkill: CraftSkill | null; onClose: () => void
}) {
  const [skill, setSkill] = useState<CraftSkill | null>(null)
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
  const choosingBranch = skill === WEAPON_TOOL_SKILL && !branch
  const scope: CraftScope | null = skill && !choosingBranch ? { skillId: skill, ...(branch ? { branch } : {}) } : null
  const canManage = scope !== null && (owner || mainSkill === skill)
  const editing = canManage && categoryEdit !== undefined
  const managing = canManage && manageCategories
  const current = scope ? activeCraftCategories(categories, scope) : []
  const options = [...current.map((entry) => entry.name), DEFAULT_CRAFT_CATEGORY]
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
    setCategory(DEFAULT_CRAFT_CATEGORY)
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
      setError(describeError(cause, '제작 요청을 추가하지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={skill ? craftRequestTitle(skill, branch) : '제작 요청'}
    busy={busy} onClose={editing ? closeCategory : managing ? closeManagement : onClose} initialFocus={job}>
    {!skill ? <div className="craft-chooser" aria-label="제작 직업 선택">
      {CRAFT_SKILLS.map((id, index) => <button key={id} ref={index === 0 ? job : undefined} type="button"
        className="button secondary" onClick={() => selectJob(id)}><SkillIcon id={id} />{SKILL_NAMES[id]}</button>)}
    </div> : choosingBranch ? <>
      <div className="craft-chooser" aria-label="무기와 도구 분류 선택">
        {CRAFT_BRANCHES.map((value, index) => <button key={value} ref={index === 0 ? firstBranch : undefined}
          type="button" className="button secondary" onClick={() => selectJob(WEAPON_TOOL_SKILL, value)}>{CRAFT_BRANCH_NAMES[value]}</button>)}
      </div>
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={() => selectJob(null)}>직업 다시 선택</button>
      </div>
    </> : <>
      <form className="nickname-form craft-form" onSubmit={submit} noValidate hidden={editing || managing}>
        <fieldset className="craft-picks">
          <legend>제작 종류</legend>
          <div className="craft-pick-buttons">
            {options.map((name) => <button key={name} ref={name === DEFAULT_CRAFT_CATEGORY ? defaultCategory : undefined}
              className={`button ${category === name ? 'primary' : 'secondary'}`} type="button"
              aria-pressed={category === name} disabled={busy} onClick={() => { setCategory(name); setError('') }}>{name}</button>)}
          </div>
          {!hasSelection && <p className="small muted">종류 목록이 변경됐습니다. 다시 선택해 주세요.</p>}
          {canManage && <div className="craft-catalog-actions">
            <button className="button plain" type="button" disabled={!online || busy}
              onClick={() => { setError(''); setCategoryEdit(null) }}>종류 추가</button>
            <button className="button plain" type="button" disabled={!online || busy || current.length === 0}
              onClick={() => { setError(''); setManageCategories(true) }}>종류 관리</button>
          </div>}
        </fieldset>
        {catalogError && <div className="announcement-error">
          <p className="error-text" role="alert">{catalogError}</p>
          <button className="button secondary compact" type="button" onClick={() => setCatalogRevision((value) => value + 1)}>종류 다시 불러오기</button>
        </div>}
        <label>요청 내용<input ref={item} type="text" maxLength={CRAFT_ITEM_LIMIT} required disabled={busy} /></label>
        <label>수량<input name="quantity" type="number" inputMode="numeric" min={1} max={MAX_RESOURCE_QUANTITY}
          step={1} defaultValue={1} disabled={busy} /></label>
        <label>요청자<input type="text" value={nickname} readOnly /></label>
        {error && !editing && !managing && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button secondary" type="button" disabled={busy} onClick={() => selectJob(branch ? WEAPON_TOOL_SKILL : null)}>
            {branch ? '분류 다시 선택' : '직업 다시 선택'}
          </button>
          <button className="button primary" type="submit" disabled={busy || !online || !hasSelection}>{busy ? '추가 중…' : '제작 요청 추가'}</button>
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
        <label>{categoryEdit ? '제작 종류 이름' : '새 제작 종류'}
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
