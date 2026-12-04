import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import {
  formatResourceLevel, isResourceVisible, MAX_RESOURCE_QUANTITY, OTHER_RESOURCE_CATEGORY,
  RESOURCE_DAY_MS, RESOURCE_GROUP_NAMES, RESOURCE_LEVELS, RESOURCE_NOTE_LIMIT,
  resourceCategoryGroup, resourceDayStart, type ResourceDetails, type ResourceGroup, type ResourceRequest,
} from './lib/resources'
import { MAX_LEVEL } from './lib/skills'
import { describeError, type ResourceStore } from './lib/store'
import { useResourceCatalog } from './resource-catalog'
import { ChoiceTabs, Icon, Modal } from './ui'

const dateLabel = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })

export function ResourceBoard({ uid, store, nickname, online, admin, requestOpen, onCloseRequest }: {
  uid: string
  store: ResourceStore
  nickname: string
  online: boolean
  admin: boolean
  requestOpen: boolean
  onCloseRequest: () => void
}) {
  const [day, setDay] = useState(resourceDayStart)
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

  return <section className="panel resource-board" aria-labelledby="resource-heading">
    <div className="section-heading">
      <h2 id="resource-heading"><Icon name="resources" /> 오늘의 자원 요청</h2>
      <time className="small muted" dateTime={new Date(day + RESOURCE_DAY_MS).toISOString().slice(0, 10)}>{dateLabel.format(day)}</time>
    </div>
    {requestOpen && <ResourceRequestDialog store={store} online={online} uid={uid} nickname={nickname} onClose={onCloseRequest} />}
    <RequestList day={day} store={store} uid={uid} online={online} admin={admin} />
  </section>
}

function ResourceRequestDialog({ store, online, uid, nickname, editing, onClose }: {
  store: ResourceStore
  online: boolean
  uid: string
  nickname: string
  editing?: ResourceRequest
  onClose: () => void
}) {
  const [pickedGroup, setGroup] = useState<ResourceGroup | null>(null)
  const [category, setCategory] = useState(editing?.category ?? '')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const firstTab = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const { items, error: catalogError, retry } = useResourceCatalog(store)
  const initialGroup = editing ? editing.group ?? resourceCategoryGroup(editing.category, items?.find((item) => item.name === editing.category)) : 'gathering'
  const group = pickedGroup ?? initialGroup
  const options = items?.filter((item) => item.group === group && item.name !== OTHER_RESOURCE_CATEGORY).map(({ name }) => name)
  if (options) {
    if (editing && group === initialGroup && editing.category !== OTHER_RESOURCE_CATEGORY && !options.includes(editing.category)) options.push(editing.category)
    if (items?.some((item) => item.name === OTHER_RESOURCE_CATEGORY) || editing?.category === OTHER_RESOURCE_CATEGORY) options.push(OTHER_RESOURCE_CATEGORY)
  }
  const canSave = !saving && online && !catalogError && !!options?.includes(category)
  const oldLevel = editing?.minLevel

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    const form = event.currentTarget
    const data = new FormData(form)
    const quantityInput = form.elements.namedItem('quantity') as HTMLInputElement
    const quantity = !quantityInput.validity.badInput && quantityInput.value === '' ? null : quantityInput.valueAsNumber
    setSaving(true)
    setFormError('')
    try {
      const input: ResourceDetails = {
        name: String(data.get('name') ?? ''),
        category,
        group: category === OTHER_RESOURCE_CATEGORY ? group : undefined,
        note: String(data.get('note') ?? ''),
        minLevel: Number(data.get('minLevel') ?? NaN),
        quantity,
      }
      if (editing) await store.editRequest(editing, input)
      else await store.addRequest({ ...input, requester: nickname }, uid)
      onClose()
    } catch (error) {
      setFormError(describeError(error, '요청을 저장할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setSaving(false)
    }
  }

  return <Modal title={editing ? '자원 요청 수정' : '자원 요청'} busy={saving} onClose={onClose} initialFocus={editing ? nameInput : firstTab}>
    <form className="resource-form" onSubmit={save} noValidate>
      <ChoiceTabs label="자원 분류" names={RESOURCE_GROUP_NAMES} value={group} firstTab={firstTab} disabled={saving}
        onChange={(next) => {
          if (next === group) return
          setGroup(next)
          setCategory('')
          setFormError('')
        }}>
        <div className="resource-picks">
          {catalogError ? <div className="resource-error">
            <p role="alert" className="error-text">{catalogError}</p>
            <button type="button" className="button secondary compact" onClick={retry}>종류 다시 불러오기</button>
          </div> : !options ? <p className="small muted" role="status">자원 종류를 불러오는 중…</p> : options.length === 0
            ? <p className="small muted">등록된 자원 종류가 없습니다.</p>
            : <div className="craft-pick-buttons" role="group" aria-label="자원 종류">
              {options.map((name) => <button key={name} type="button" disabled={saving || !online}
                className={category === name ? 'button primary' : 'button secondary'} aria-pressed={category === name}
                onClick={() => { setCategory(name); setFormError('') }}>{name}</button>)}
            </div>}
        </div>
      </ChoiceTabs>
      <fieldset disabled={saving || !online}>
        <label>자원 이름 <small className="muted">선택</small><input ref={nameInput} name="name" type="text" maxLength={40} defaultValue={editing?.name}
          placeholder="예: 철쭉 열매" /></label>
        <label>희망 레벨<select aria-label="희망 레벨" name="minLevel" defaultValue={oldLevel ?? MAX_LEVEL} required>
          {oldLevel !== undefined && !RESOURCE_LEVELS.includes(oldLevel) && <option value={oldLevel}>{formatResourceLevel(oldLevel)}</option>}
          {RESOURCE_LEVELS.map((level) => <option key={level} value={level}>{formatResourceLevel(level)}</option>)}
        </select></label>
        <label>수량 <small className="muted">선택</small><input aria-label="수량" name="quantity" type="number" min={1} max={MAX_RESOURCE_QUANTITY} step={1}
          inputMode="numeric" placeholder="제한 없음" defaultValue={editing?.quantity ?? ''} /></label>
        <label>요청자<input name="requester" type="text" value={nickname} readOnly /></label>
        <label className="resource-note-field">부가설명 <small className="muted">선택</small><input aria-label="부가설명" name="note" type="text"
          maxLength={RESOURCE_NOTE_LIMIT} defaultValue={editing?.note} placeholder="예: 마을 창고에 넣어 주세요" /></label>
      </fieldset>
      {formError && <p className="error-text" role="alert">{formError}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={onClose} disabled={saving}>취소</button>
        <button className="button primary" type="submit" disabled={!canSave}>{saving ? '저장 중…' : editing ? '수정 저장' : '요청 추가'}</button>
      </div>
    </form>
  </Modal>
}

type RequestListState = { status: 'loading' } | { status: 'error'; message: string }
  | { status: 'ready'; requests: ResourceRequest[] }

function RequestList({ day, store, uid, online, admin }: { day: number; store: ResourceStore; uid: string; online: boolean; admin: boolean }) {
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
      await store.cancelRequest(item.id)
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

  const visible = state.requests.filter((item) => isResourceVisible(item, day) && !hidden.includes(item.id))
  const pending = visible.filter((item) => item.status === 'requested')
  const remaining = pending.reduce((sum, item) => item.quantity === null ? sum : sum + BigInt(item.quantity - item.deliveredQuantity), 0n)
  const unlimited = pending.filter((item) => item.quantity === null).length
  return <>
    <p className="small muted resource-count" role="status">수집할 요청 {pending.length}개 · 남은 수량 {remaining.toLocaleString('ko-KR')}개{unlimited > 0 && ` · 제한 없음 ${unlimited}건`}</p>
    {cancelError && <p className="error-text" role="alert">{cancelError}</p>}
    {visible.length ? <>
      <p id="request-cancel-help" className="resource-hint muted">요청을 길게 누르면 취소 버튼이 나타납니다.</p>
      <ul className="resource-list" aria-label="오늘의 자원 요청 목록">
        {visible.map((item) => <RequestRow key={item.id} item={item} store={store} uid={uid} online={online}
          canEdit={admin || item.requesterId === uid} onCancel={() => void cancel(item)} />)}
      </ul>
    </> : <p className="resource-empty muted">오늘 등록된 자원 요청이 없습니다.</p>}
  </>
}

function RequestRow({ item, store, uid, online, canEdit, onCancel }: {
  item: ResourceRequest; store: ResourceStore; uid: string; online: boolean; canEdit: boolean; onCancel: () => void
}) {
  const [delivering, setDelivering] = useState(false)
  const [showCancel, setShowCancel] = useState(false)
  const [editing, setEditing] = useState<ResourceRequest | null>(null)
  const press = useRef<{ x: number; y: number; timer: number } | null>(null)
  const name = item.name || item.category
  const legacyCompletion = item.status === 'completed' && item.quantity !== null && item.deliveredQuantity < item.quantity
  const contributions = Object.entries(item.deliveries).sort(([, a], [, b]) => a.nickname.localeCompare(b.nickname, 'ko'))
  useEffect(() => () => window.clearTimeout(press.current?.timer), [])

  function clearPress() {
    window.clearTimeout(press.current?.timer)
    press.current = null
  }

  function startPress(event: PointerEvent<HTMLLIElement>) {
    if (!online || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('button, dialog')) return
    clearPress()
    press.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => setShowCancel(true), 550) }
  }

  return <li className="resource-row" data-status={item.status} tabIndex={0} aria-describedby="request-cancel-help" aria-keyshortcuts="Shift+F10"
    onPointerDown={startPress} onPointerUp={clearPress} onPointerLeave={clearPress} onPointerCancel={clearPress}
    onPointerMove={(event) => {
      if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) clearPress()
    }} onContextMenu={(event) => {
      if (!online || (event.target as Element).closest('button, dialog')) return
      event.preventDefault()
      setShowCancel(true)
    }} onKeyDown={(event) => {
      if ((event.target as Element).closest('dialog')) return
      if (event.key === 'Escape') setShowCancel(false)
      if (online && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
        event.preventDefault()
        setShowCancel(true)
      }
    }}>
    <div className="resource-name">
      <strong>{name}</strong>{name !== item.category && <span className="skill-badge">{item.category}</span>}
      {item.category === OTHER_RESOURCE_CATEGORY && item.group && <span className="skill-badge">{RESOURCE_GROUP_NAMES[item.group]}</span>}
      {item.status === 'completed' && <span className="resource-completed">완료됨</span>}
    </div>
    <span className="resource-level" data-max={item.minLevel === MAX_LEVEL || undefined}>{formatResourceLevel(item.minLevel, true)}</span>
    <span className="resource-quantity">
      {item.quantity === null ? <>제한 없음 · <strong>{item.deliveredQuantity.toLocaleString('ko-KR')}</strong>개 납품</>
        : legacyCompletion ? <>{item.quantity.toLocaleString('ko-KR')}개 요청{item.deliveredQuantity > 0 && ` · ${item.deliveredQuantity.toLocaleString('ko-KR')}개 추가 납품`}</>
        : <><strong>{item.deliveredQuantity.toLocaleString('ko-KR')}</strong> / {item.quantity.toLocaleString('ko-KR')}개</>}
    </span>
    <span className="resource-requester"><span className="muted">요청자</span> {item.requester}</span>
    <div className="resource-actions">
      {showCancel && <button className="button plain" type="button" disabled={!online} onClick={onCancel}>취소</button>}
      {canEdit && <button className="button secondary" type="button" disabled={!online} aria-label={`${name} 수정`} aria-haspopup="dialog"
        onClick={() => setEditing(item)}>수정</button>}
      <button className="button secondary" type="button" disabled={!online} aria-label={`${name} 납품`} aria-haspopup="dialog"
        onClick={() => setDelivering(true)}>납품</button>
    </div>
    {item.note && <p className="resource-note"><span className="muted">부가설명</span> {item.note}</p>}
    {!!contributions.length && <p className="resource-deliveries">
      <span className="muted">납품 내역</span>
      {contributions.map(([id, entry]) => <span key={id}>{entry.nickname} {entry.quantity.toLocaleString('ko-KR')}개</span>)}
    </p>}
    {delivering && <DeliveryDialog name={name} online={online} onClose={() => setDelivering(false)}
      onDeliver={(quantity) => store.deliverRequest(item.id, uid, quantity)} />}
    {editing && canEdit && <ResourceRequestDialog store={store} online={online} uid={uid} nickname={editing.requester}
      editing={editing} onClose={() => setEditing(null)} />}
  </li>
}

function DeliveryDialog({ name, online, onClose, onDeliver }: {
  name: string; online: boolean; onClose: () => void; onDeliver: (quantity: number) => Promise<void>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function deliver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !online) return
    setBusy(true)
    setError('')
    try {
      await onDeliver(input.current?.valueAsNumber ?? NaN)
      onClose()
    } catch (cause) {
      setError(describeError(cause, '납품을 기록할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={`${name} 납품`} busy={busy} closeButton={false} onClose={onClose} initialFocus={input}>
    <form className="nickname-form" onSubmit={deliver} noValidate>
      <label>납품 수량<input ref={input} type="number" min={1} max={MAX_RESOURCE_QUANTITY} step={1} inputMode="numeric" required disabled={busy} /></label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" disabled={busy} onClick={onClose}>닫기</button>
        <button className="button primary" type="submit" disabled={busy || !online}>{busy ? '저장 중…' : '납품 기록'}</button>
      </div>
    </form>
  </Modal>
}
