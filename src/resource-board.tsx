import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  formatResourceLevel, MAX_RESOURCE_QUANTITY, RESOURCE_CATEGORIES, RESOURCE_DAY_MS, RESOURCE_LEVELS, resourceCategoryId,
  resourceDayStart, type RequestStatus, type ResourceRequest,
} from './lib/resources'
import { MAX_LEVEL } from './lib/skills'
import { describeError, type ResourceStore } from './lib/store'
import { Icon, Modal } from './ui'

const dateLabel = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })
const CREATE_CATEGORY = 'create-category'

export function ResourceBoard({ store, nickname, online, admin }: {
  store: ResourceStore
  nickname: string
  online: boolean
  admin: boolean
}) {
  const [day, setDay] = useState(resourceDayStart)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState<string[]>([...RESOURCE_CATEGORIES])
  const [catalogError, setCatalogError] = useState('')
  const [catalogRevision, setCatalogRevision] = useState(0)
  const [categoryMode, setCategoryMode] = useState<'add' | 'rename' | null>(null)
  const selectedCategory = categories.includes(category) ? category : ''

  useEffect(() => store.watchCategories((items) => {
    setCategories(items)
    setCatalogError('')
  }, (error) => setCatalogError(describeError(error, '추가된 자원 종류를 불러오지 못했습니다.'))), [catalogRevision, store])

  useEffect(() => {
    let timer: number | undefined
    function refreshDay() {
      const today = resourceDayStart()
      setDay(today)
      window.clearTimeout(timer)
      timer = window.setTimeout(refreshDay, today + RESOURCE_DAY_MS - Date.now() + 100)
    }
    refreshDay()
    window.addEventListener('focus', refreshDay)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refreshDay)
    }
  }, [])

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !online) return
    const form = event.currentTarget
    const data = new FormData(form)
    setSaving(true)
    setFormError('')
    try {
      await store.addRequest({
        name: String(data.get('name') ?? ''),
        category: selectedCategory,
        minLevel: Number(data.get('minLevel') ?? NaN),
        quantity: Number(data.get('quantity')),
        requester: nickname,
      })
      form.reset()
      setCategory('')
    } catch (error) {
      setFormError(describeError(error, '요청을 추가할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setSaving(false)
    }
  }

  return <section className="panel resource-board" aria-labelledby="resource-heading">
    <div className="section-heading">
      <h2 id="resource-heading"><Icon name="resources" /> 오늘의 자원 요청</h2>
      <div className="resource-heading-tools">
        <time className="small muted" dateTime={new Date(day + RESOURCE_DAY_MS).toISOString().slice(0, 10)}>
          {dateLabel.format(day)}
        </time>
        {admin && <button className="button secondary compact" type="button" disabled={!online || !categories.length}
          onClick={() => setCategoryMode('rename')}>종류 수정</button>}
      </div>
    </div>
    <form className="resource-form" onSubmit={add} noValidate>
      <fieldset disabled={saving || !online}>
        <label>자원 이름 <small className="muted">선택</small><input name="name" type="text" maxLength={40}
          placeholder="예: 철쭉 열매" /></label>
        <label>자원 종류<select aria-label="자원 종류" name="category" value={selectedCategory ? resourceCategoryId(selectedCategory) : ''} required onChange={(event) => {
          const value = event.target.value
          if (value === CREATE_CATEGORY) setCategoryMode('add')
          else setCategory(categories.find((item) => resourceCategoryId(item) === value) ?? '')
        }}>
          <option value="">종류 선택</option>
          {categories.map((item) => <option key={item} value={resourceCategoryId(item)}>{item}</option>)}
          <option value={CREATE_CATEGORY}>＋ 종류 추가</option>
        </select></label>
        <label>희망 레벨<select aria-label="희망 레벨" name="minLevel" defaultValue={MAX_LEVEL} required>
          {RESOURCE_LEVELS.map((level) => <option key={level} value={level}>{formatResourceLevel(level)}</option>)}
        </select></label>
        <label>수량<input name="quantity" type="number" min={1} max={MAX_RESOURCE_QUANTITY} step={1}
          inputMode="numeric" placeholder="예: 24" required /></label>
        <label>요청자<input name="requester" type="text" value={nickname} readOnly /></label>
        <button className="button primary" type="submit">{saving ? '추가 중…' : '요청 추가'}</button>
      </fieldset>
      {formError && <p className="error-text" role="alert">{formError}</p>}
    </form>
    {catalogError && <div className="notice danger resource-error">
      <p role="alert">{catalogError}</p>
      <button className="button secondary" type="button" onClick={() => setCatalogRevision((current) => current + 1)}>종류 다시 불러오기</button>
    </div>}
    {categoryMode && (categoryMode === 'add' || admin) && <CategoryDialog store={store} online={online} mode={categoryMode}
      categories={categories} initialCategory={selectedCategory} onClose={() => setCategoryMode(null)}
      onSave={(name, previous) => {
        setCategories((items) => items.includes(name) ? items : previous ? items.map((item) => item === previous ? name : item) : [...items, name])
        if (!previous || category === previous) setCategory(name)
        setCategoryMode(null)
      }} onRemove={(name) => {
        setCategories((items) => items.filter((item) => item !== name))
        if (category === name) setCategory('')
        setCategoryMode(null)
      }} />}
    <RequestList key={day} day={day} store={store} online={online} />
  </section>
}

function CategoryDialog({ store, online, mode, categories, initialCategory, onClose, onSave, onRemove }: {
  store: ResourceStore; online: boolean; mode: 'add' | 'rename'; categories: string[]; initialCategory: string;
  onClose: () => void; onSave: (name: string, previous?: string) => void; onRemove: (name: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const removeButton = useRef<HTMLButtonElement>(null)
  const [source, setSource] = useState(initialCategory || categories[0] || '')
  const [saving, setSaving] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)
  const [error, setError] = useState('')
  const rename = mode === 'rename'
  const action = rename ? '수정' : '추가'
  const canChange = !saving && online && (!rename || categories.includes(source))

  useEffect(() => {
    if (confirmingRemoval) cancelButton.current?.focus()
  }, [confirmingRemoval])

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canChange || confirmingRemoval) return
    setSaving(true)
    setError('')
    try {
      const name = String(new FormData(event.currentTarget).get('name') ?? '')
      if (rename) onSave(await store.renameCategory(source, name), source)
      else onSave(await store.addCategory(name))
    } catch (cause) {
      setError(describeError(cause, `자원 종류를 ${action}할 수 없습니다. 다시 시도해 주세요.`))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!rename || !canChange || !confirmingRemoval) return
    setSaving(true)
    setError('')
    try {
      await store.removeCategory(source)
      onRemove(source)
    } catch (cause) {
      setError(describeError(cause, '자원 종류를 삭제할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setSaving(false)
    }
  }

  function cancelRemoval() {
    setConfirmingRemoval(false)
    setError('')
    requestAnimationFrame(() => removeButton.current?.focus())
  }

  const title = confirmingRemoval ? '자원 종류 삭제' : `자원 종류 ${action}`
  return <Modal title={title} busy={saving} onClose={confirmingRemoval ? cancelRemoval : onClose}
    description={confirmingRemoval ? undefined : rename ? '새 요청부터 변경한 이름을 사용할 수 있습니다.' : '추가한 종류는 모든 부족원이 선택할 수 있습니다.'}
    closeButton={!confirmingRemoval} initialFocus={input}>
    <form className="nickname-form category-form" hidden={confirmingRemoval} onSubmit={add}>
      {rename && <label>수정할 종류<select aria-label="수정할 종류" value={source} onChange={(event) => setSource(event.target.value)} disabled={saving}>
        {categories.map((name) => <option key={name}>{name}</option>)}
      </select></label>}
      <label>새 자원 종류<input key={source} ref={input} name="name" type="text" defaultValue={rename ? source : ''} maxLength={24} required disabled={saving} /></label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="category-actions">
        <button className="button primary" type="submit" disabled={!canChange}>
          {saving ? `${action} 중…` : `종류 ${action}`}
        </button>
        {rename && <button ref={removeButton} className="button plain" type="button" disabled={!canChange}
          onClick={() => { setError(''); setConfirmingRemoval(true) }}>종류 삭제</button>}
      </div>
    </form>
    {confirmingRemoval && <>
      <p><strong>{source}</strong> 항목을 새 요청의 선택 목록에서 삭제할까요? 이미 등록된 요청은 그대로 표시됩니다.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button ref={cancelButton} className="button secondary" type="button" disabled={saving} onClick={cancelRemoval}>취소</button>
        <button className="button destructive" type="button" disabled={!canChange} onClick={() => void remove()}>
          {saving ? '삭제 중…' : '종류 삭제'}
        </button>
      </div>
    </>}
  </Modal>
}

type RequestListState = { status: 'loading' } | { status: 'error'; message: string }
  | { status: 'ready'; requests: ResourceRequest[] }

function RequestList({ day, store, online }: { day: number; store: ResourceStore; online: boolean }) {
  const [state, setState] = useState<RequestListState>({ status: 'loading' })
  const [revision, setRevision] = useState(0)
  const [hidden, setHidden] = useState<string[]>([])
  const [cancelError, setCancelError] = useState('')
  useEffect(() => store.watchRequests(day,
    (items) => setState({
      status: 'ready',
      requests: items.filter((item) => item.status !== 'cancelled').sort((a, b) =>
        Number(a.status === 'completed') - Number(b.status === 'completed') || b.createdAt - a.createdAt),
    }),
    (error) => setState({ status: 'error', message: describeError(error, '자원 요청을 불러오지 못했습니다.') }),
  ), [day, revision, store])

  async function cancel(item: ResourceRequest) {
    if (!online) return
    setHidden((ids) => [...ids, item.id])
    setCancelError('')
    try {
      await store.updateRequest(item.id, item.status, 'cancelled')
    } catch (error) {
      setHidden((ids) => ids.filter((id) => id !== item.id))
      setCancelError(describeError(error, '요청을 취소할 수 없습니다. 다시 시도해 주세요.'))
    }
  }

  if (state.status === 'loading') return <p className="resource-empty muted" role="status">오늘의 요청을 불러오는 중…</p>
  if (state.status === 'error') return <div className="notice danger resource-error">
    <p role="alert">{state.message}</p>
    <button className="button secondary" type="button" onClick={() => {
      setState({ status: 'loading' })
      setRevision((current) => current + 1)
    }}>다시 불러오기</button>
  </div>

  const visible = state.requests.filter((item) => !hidden.includes(item.id))
  const pending = visible.filter((item) => item.status === 'requested')
  const total = pending.reduce((sum, item) => sum + BigInt(item.quantity), 0n)
  return <>
    <p className="small muted resource-count" role="status">수집할 요청 {pending.length}개 · 총 {total.toLocaleString('ko-KR')}개</p>
    {cancelError && <p className="error-text" role="alert">{cancelError}</p>}
    {visible.length ? <ul className="resource-list" aria-label="오늘의 자원 요청 목록">
      {visible.map((item) => <RequestRow key={item.id} item={item} store={store} online={online} onCancel={() => void cancel(item)} />)}
    </ul> : <p className="resource-empty muted">오늘 등록된 자원 요청이 없습니다.</p>}
  </>
}

function RequestRow({ item, store, online, onCancel }: {
  item: ResourceRequest; store: ResourceStore; online: boolean; onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const disabled = busy || !online
  const name = item.name || item.category
  async function update(next: RequestStatus) {
    if (disabled) return
    setBusy(true)
    setError('')
    try {
      await store.updateRequest(item.id, item.status, next)
    } catch (cause) {
      setError(describeError(cause, '요청 상태를 바꿀 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  return <li className="resource-row" data-status={item.status}>
    <div className="resource-name"><strong>{name}</strong>{name !== item.category && <span className="skill-badge">{item.category}</span>}</div>
    <span className="resource-level" data-max={item.minLevel === MAX_LEVEL || undefined}>{formatResourceLevel(item.minLevel, true)}</span>
    <span className="resource-quantity"><strong>{item.quantity.toLocaleString('ko-KR')}</strong>개</span>
    <span className="resource-requester"><span className="muted">요청자</span> {item.requester}</span>
    <div className="resource-actions">
      <label className="resource-check">
        <input type="checkbox" checked={item.status === 'completed'} disabled={disabled} aria-label={`${name} 완료`}
          onChange={(event) => void update(event.target.checked ? 'completed' : 'requested')} />
        {item.status === 'completed' ? '완료됨' : '완료'}
      </label>
      <button className="button plain" type="button" disabled={disabled} onClick={onCancel}>취소</button>
    </div>
    {error && <p className="error-text small resource-row-error" role="alert">{error}</p>}
  </li>
}
