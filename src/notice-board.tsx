import { useEffect, useRef, useState, type FormEvent } from 'react'
import { NOTICE_LIMIT, NOTICE_TITLE_LIMIT, noticeTitle, type Notice } from './lib/model'
import { describeError, type NoticeStore } from './lib/store'
import { Icon, Modal } from './ui'

type NoticeAction = { type: 'edit'; original: Notice | null } | { type: 'delete'; original: Notice }

export function NoticeBoard({ store, admin, online }: { store: NoticeStore; admin: boolean; online: boolean }) {
  const [notice, setNotice] = useState<Notice | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState<NoticeAction | null>(null)

  useEffect(() => store.watchNotice((text) => { setNotice(text); setError('') }, (cause) => {
    setError(describeError(cause, '공지사항을 불러오지 못했습니다.'))
  }), [store, revision])

  return <section className="panel announcement-panel" aria-labelledby="announcement-heading">
    <div className="section-heading">
      <h2 id="announcement-heading"><Icon name="notice" /> 공지사항</h2>
      {admin && notice !== undefined && !error && <div className="heading-actions">
        <button className="button secondary compact" type="button" disabled={!online} aria-haspopup="dialog"
          onClick={() => setAction({ type: 'edit', original: notice })}>{notice ? '공지 수정' : '공지 등록'}</button>
        {notice && <button className="button plain compact" type="button" disabled={!online} aria-haspopup="dialog"
          onClick={() => setAction({ type: 'delete', original: notice })}>공지 삭제</button>}
      </div>}
    </div>
    {error && <div className="announcement-error">
      <p role="alert" className="error-text">{error}</p>
      <button className="button secondary compact" type="button" onClick={() => { setError(''); setRevision((value) => value + 1) }}>다시 불러오기</button>
    </div>}
    {notice ? <details className="announcement-disclosure" key={JSON.stringify(notice)}>
      <summary><span>{noticeTitle(notice)}</span></summary>
      <p className="announcement-text">{notice.text}</p>
    </details> : !error && <p className="muted small" role="status">
      {notice === undefined ? '공지사항을 불러오는 중…' : '등록된 공지사항이 없습니다.'}
    </p>}
    {admin && action && <NoticeDialog action={action} online={online} store={store} onClose={() => setAction(null)} />}
  </section>
}

function NoticeDialog({ action, store, online, onClose }: {
  action: NoticeAction; store: NoticeStore; online: boolean; onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const remove = action.type === 'delete'
  const title = remove ? '공지사항을 삭제할까요?' : action.original ? '공지사항 수정' : '공지사항 등록'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !online) return
    setBusy(true)
    setError('')
    try {
      if (action.type === 'delete') await store.deleteNotice(action.original)
      else {
        const fields = new FormData(event.currentTarget)
        await store.saveNotice({ title: String(fields.get('title') ?? ''), text: String(fields.get('text') ?? '') }, action.original)
      }
      onClose()
    } catch (cause) {
      setError(describeError(cause, '공지 변경을 완료할 수 없습니다. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={title} onClose={onClose} busy={busy} closeButton={false}
    description={remove ? '삭제하면 대시보드에서 공지가 내려갑니다.' : undefined} initialFocus={remove ? cancel : input}>
    <form className="nickname-form" onSubmit={submit}>
      {!remove && <>
        <label>공지 제목<input ref={input} name="title" type="text" maxLength={NOTICE_TITLE_LIMIT} defaultValue={action.original?.title ?? ''}
          placeholder="비워 두면 내용 첫 줄을 사용합니다" disabled={busy} /></label>
        <label>공지 내용<textarea name="text" rows={5} maxLength={NOTICE_LIMIT} required defaultValue={action.original?.text ?? ''} disabled={busy} /></label>
      </>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" ref={cancel} className="button secondary" disabled={busy} onClick={onClose}>취소</button>
        <button type="submit" className={`button ${remove ? 'destructive' : 'primary'}`} disabled={busy || !online}>
          {busy ? '처리 중…' : remove ? '공지 삭제' : '공지 저장'}
        </button>
      </div>
    </form>
  </Modal>
}
