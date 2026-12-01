import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CRAFT_BRANCH_NAMES, CRAFT_BRANCHES, CRAFT_ITEM_LIMIT, CRAFT_SKILLS, DEFAULT_CRAFT_CATEGORY, WEAPON_TOOL_SKILL,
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
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [catalogRevision, setCatalogRevision] = useState(0)
  const job = useRef<HTMLButtonElement>(null)
  const firstBranch = useRef<HTMLButtonElement>(null)
  const item = useRef<HTMLInputElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const newCategory = useRef<HTMLInputElement>(null)
  const choosingBranch = skill === WEAPON_TOOL_SKILL && !branch
  const scope: CraftScope | null = skill && !choosingBranch ? { skillId: skill, ...(branch ? { branch } : {}) } : null
  const canAdd = scope !== null && (owner || mainSkill === skill)
  const addingCategory = adding && canAdd

  useEffect(() => store.watchCraftCategories((entries) => { setCategories(entries); setCatalogError('') },
    (cause) => setCatalogError(describeError(cause, '제작 종류를 불러오지 못했습니다.'))), [catalogRevision, store])

  useEffect(() => {
    if (addingCategory) newCategory.current?.focus()
    else if (choosingBranch) firstBranch.current?.focus()
    else if (skill) item.current?.focus()
    else job.current?.focus()
  }, [addingCategory, choosingBranch, skill])

  function selectJob(value: CraftSkill | null, nextBranch?: CraftBranch) {
    setError('')
    setAdding(false)
    setCategory(DEFAULT_CRAFT_CATEGORY)
    setSkill(value)
    setBranch(nextBranch)
  }

  function closeCategory() {
    setAdding(false)
    setError('')
    requestAnimationFrame(() => addButton.current?.focus())
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!scope || !canAdd || !online || busy) return
    setBusy(true)
    setError('')
    try {
      const added = await store.addCraftCategory(scope, newCategory.current?.value ?? '')
      setCategories((items) => items.some((entry) =>
        entry.skillId === added.skillId && entry.branch === added.branch && entry.name === added.name) ? items : [...items, added])
      setCategory(added.name)
      closeCategory()
    } catch (cause) {
      setError(describeError(cause, '제작 종류를 추가하지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!scope || addingCategory || !online || busy) return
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

  const options = [DEFAULT_CRAFT_CATEGORY, ...categories.filter((entry) => entry.skillId === skill && entry.branch === branch)
    .map((entry) => entry.name).sort((a, b) => a.localeCompare(b, 'ko'))]
  return <Modal title={skill ? craftRequestTitle(skill, branch) : '제작 요청'}
    busy={busy} onClose={addingCategory ? closeCategory : onClose} initialFocus={job}>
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
      <form className="nickname-form craft-form" onSubmit={submit} noValidate hidden={addingCategory}>
        <label>요청 물품명<input ref={item} type="text" maxLength={CRAFT_ITEM_LIMIT} required disabled={busy} /></label>
        <div className="craft-category-field">
          <label>종류<select value={category} onChange={(event) => setCategory(event.target.value)} disabled={busy}>
            {options.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          {canAdd && <button ref={addButton} className="button secondary" type="button" disabled={!online || busy}
            onClick={() => { setError(''); setAdding(true) }}>종류 추가</button>}
        </div>
        {catalogError && <div className="announcement-error">
          <p className="error-text" role="alert">{catalogError}</p>
          <button className="button secondary compact" type="button" onClick={() => setCatalogRevision((value) => value + 1)}>종류 다시 불러오기</button>
        </div>}
        <label>수량<input name="quantity" type="number" inputMode="numeric" min={1} max={MAX_RESOURCE_QUANTITY}
          step={1} placeholder="1개" disabled={busy} /></label>
        <label>요청자<input type="text" value={nickname} readOnly /></label>
        {error && !addingCategory && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button secondary" type="button" disabled={busy} onClick={() => selectJob(branch ? WEAPON_TOOL_SKILL : null)}>
            {branch ? '분류 다시 선택' : '직업 다시 선택'}
          </button>
          <button className="button primary" type="submit" disabled={busy || !online}>{busy ? '추가 중…' : '제작 요청 추가'}</button>
        </div>
      </form>
      {addingCategory && <form className="nickname-form" onSubmit={saveCategory}>
        <label>새 제작 종류<input ref={newCategory} type="text" maxLength={24} required disabled={busy} /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={closeCategory} disabled={busy}>취소</button>
          <button type="submit" className="button primary" disabled={busy || !online}>{busy ? '추가 중…' : '종류 추가'}</button>
        </div>
      </form>}
    </>}
  </Modal>
}
