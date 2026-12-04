import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isResourceGroup, RESOURCE_GROUP_NAMES, type ResourceGroup, type ResourceOption } from './lib/resources'
import { describeError, type ResourceStore } from './lib/store'
import { ChoiceTabs, Modal } from './ui'

export function useResourceCatalog(store: ResourceStore) {
  const [items, setItems] = useState<ResourceOption[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => store.watchCategories((entries) => { setItems(entries); setError('') },
    (cause) => setError(describeError(cause, '자원 종류를 불러오지 못했습니다.'))), [revision, store])
  return { items, error, retry: () => { setError(''); setRevision((current) => current + 1) } }
}

export function ResourceCatalog({ store, online }: { store: ResourceStore; online: boolean }) {
  const [group, setGroup] = useState<ResourceGroup>('gathering')
  const [editing, setEditing] = useState<ResourceOption | null>()
  const { items, error, retry } = useResourceCatalog(store)
  const options = items?.filter((item) => item.group === group)

  return <>
    <div className="page-heading"><h1>자원 종류 관리</h1></div>
    <section className="panel resource-catalog" aria-label="자원 종류 목록">
      <ChoiceTabs label="자원 분류" names={RESOURCE_GROUP_NAMES} value={group} onChange={setGroup}>
        <div className="resource-catalog-toolbar">
          <h2>{RESOURCE_GROUP_NAMES[group]} 항목</h2>
          <button className="button primary compact" type="button" onClick={() => setEditing(null)}
            aria-haspopup="dialog" disabled={!online || !items || !!error}>종류 추가</button>
        </div>
        {error ? <div className="resource-error">
          <p className="error-text" role="alert">{error}</p>
          <button className="button secondary compact" type="button" onClick={retry}>종류 다시 불러오기</button>
        </div> : !options ? <p className="muted" role="status">자원 종류를 불러오는 중…</p> : options.length === 0
          ? <p className="muted">등록된 항목이 없습니다.</p>
          : <ul className="craft-catalog-list">
            {options.map((entry) => <li key={entry.name}>
              <strong>{entry.name}</strong>
              <button className="button secondary compact" type="button" aria-haspopup="dialog" disabled={!online}
                aria-label={`${entry.name} 수정`} onClick={() => setEditing(entry)}>수정</button>
            </li>)}
          </ul>}
      </ChoiceTabs>
    </section>
    {editing !== undefined && <CategoryDialog store={store} online={online} group={group} entry={editing}
      onClose={() => setEditing(undefined)} onSaved={(next) => { setGroup(next); setEditing(undefined) }} />}
  </>
}

function CategoryDialog({ store, online, group, entry, onClose, onSaved }: {
  store: ResourceStore
  online: boolean
  group: ResourceGroup
  entry: ResourceOption | null
  onClose: () => void
  onSaved: (group: ResourceGroup) => void
}) {
  const name = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const removeButton = useRef<HTMLButtonElement>(null)
  const [chosen, setChosen] = useState(group)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const action = entry ? '수정' : '추가'
  const blocked = busy || !online

  function cancelRemoval() {
    setConfirming(false)
    setError('')
    requestAnimationFrame(() => removeButton.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (blocked || confirming) return
    const input = name.current?.value ?? ''
    setBusy(true)
    setError('')
    try {
      if (entry) await store.renameCategory(entry.name, input, chosen)
      else await store.addCategory(chosen, input)
      onSaved(chosen)
    } catch (cause) {
      setError(describeError(cause, `자원 종류를 ${action}하지 못했습니다.`))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!entry || blocked) return
    setBusy(true)
    setError('')
    try {
      await store.removeCategory(entry.name)
      onClose()
    } catch (cause) {
      setError(describeError(cause, '자원 종류를 삭제하지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={confirming ? '자원 종류 삭제' : `자원 종류 ${action}`} busy={busy} closeButton={!confirming}
    onClose={confirming ? cancelRemoval : onClose} initialFocus={name}>
    <form className="nickname-form category-form" hidden={confirming} onSubmit={save}>
      <label>자원 분류<select value={chosen} disabled={blocked} onChange={(event) => {
        if (isResourceGroup(event.target.value)) setChosen(event.target.value)
      }}>
        {Object.entries(RESOURCE_GROUP_NAMES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>자원 종류 이름<input ref={name} type="text" defaultValue={entry?.name} maxLength={24} required disabled={blocked} /></label>
      {!confirming && error && <p className="error-text" role="alert">{error}</p>}
      <div className="category-actions">
        <button className="button primary" type="submit" disabled={blocked}>{busy ? '저장 중…' : `종류 ${action}`}</button>
        {entry && <button ref={removeButton} className="button plain" type="button" disabled={blocked} onClick={() => {
          setError('')
          setConfirming(true)
          requestAnimationFrame(() => cancel.current?.focus())
        }}>종류 삭제</button>}
      </div>
    </form>
    {confirming && <>
      <p><strong>{entry?.name}</strong> 항목을 선택 목록에서 삭제할까요? 이미 등록된 요청은 그대로 표시됩니다.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button ref={cancel} className="button secondary" type="button" onClick={cancelRemoval} disabled={busy}>취소</button>
        <button className="button destructive" type="button" disabled={blocked} onClick={() => void remove()}>{busy ? '삭제 중…' : '종류 삭제'}</button>
      </div>
    </>}
  </Modal>
}
