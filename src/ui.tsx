import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { APP_NAME, TRIBE_NAME } from './lib/model'

const icons = {
  notice: 'M3 4h18v13H9l-5 3v-3H3V4Zm4 4v2h10V8H7Zm0 4v2h7v-2H7Z',
  emblem: 'M12 1 22 6.7v10.6L12 23 2 17.3V6.7L12 1Zm0 3.4L5 8.4v7.2l7 4 7-4V8.4l-7-4Zm0 2.3 4.2 7.3-4.2 3.2L7.8 14 12 6.7Zm0 3.6-1.8 3.2 1.8 1.4 1.8-1.4-1.8-3.2Z',
  dashboard: 'M3 4h8v8H3V4Zm10 0h8v5h-8V4Zm0 7h8v9h-8v-9ZM3 14h8v6H3v-6Z',
  skills: 'M12 2 22 12 12 22 2 12 12 2Zm0 4.5L6.5 12l5.5 5.5 5.5-5.5L12 6.5Zm0 2.5 3 3-3 3-3-3 3-3Z',
  resources: 'M3 5h18v5h-2v10H5V10H3V5Zm2 2v1h14V7H5Zm5 5v2h4v-2h-4Z',
  members: 'M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm7 1a3.5 3.5 0 1 1-1.7 6.6 6 6 0 0 0 .3-6.1A3.5 3.5 0 0 1 16 5ZM2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2H2Zm16 0v-2a7 7 0 0 0-1.4-4.2h.9a4.5 4.5 0 0 1 4.5 4.5V20h-4Z',
  stats: 'M3 4h2v15h16v2H3V4Zm4 8h3v5H7v-5Zm5-4h3v9h-3V8Zm5-4h3v13h-3V4Z',
  admin: 'M12 2 21 6v5c0 5.4-3.7 9-9 11-5.3-2-9-5.6-9-11V6l9-4Zm-1 6v4l-3 2v2h8v-2l-3-2V8h-2Z',
  profile: 'M12 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2H4Z',
  close: 'M6 4.6 12 10.6l6-6 1.4 1.4-6 6 6 6-1.4 1.4-6-6-6 6L4.6 18l6-6-6-6L6 4.6Z',
  chevron: 'M8 4.6 15.4 12 8 19.4 6.6 18l6-6-6-6L8 4.6Z',
  refresh: 'M12 4a8 8 0 0 1 6.3 3.1V4H20v6h-6V8.3h3.1A6.3 6.3 0 0 0 6 11H4a8 8 0 0 1 8-7ZM4 14h6v1.7H6.9A6.3 6.3 0 0 0 18 13h2a8 8 0 0 1-14.3 3.9V20H4v-6Z',
  check: 'm8.8 16.6-4.4-4.4-1.4 1.4 5.8 5.8L21 7.2l-1.4-1.4-10.8 10.8Z',
  compass: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm5 3-2.6 7.4L7 17l2.6-7.4L17 7Zm-5 3.4-1.6 1.6 1.6 1.6 1.6-1.6-1.6-1.6Z',
  main: 'M12 2 22 12 12 22 2 12 12 2Zm0 5.5L7.5 12l4.5 4.5 4.5-4.5L12 7.5Z',
  secondary: 'm12 2 9 5v3l-9-5-9 5V7l9-5Zm0 7 9 5v3l-9-5-9 5v-3l9-5Zm0 7 5 2.8-5 2.8-5-2.8 5-2.8Z',
} as const

export type IconName = keyof typeof icons

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d={icons[name]} />
  </svg>
}

export function Brand() {
  return <div className="brand" aria-label={`${TRIBE_NAME} · ${APP_NAME}`}>
    <span className="brand-mark"><Icon name="emblem" /></span>
    <div className="wordmark"><span>{APP_NAME}</span><strong>{TRIBE_NAME}</strong></div>
  </div>
}

export function ChoiceTabs<T extends string>({ label, names, value, onChange, children, disabled, firstTab }: {
  label: string
  names: Record<T, string>
  value: T
  onChange: (next: T) => void
  children: ReactNode
  disabled?: boolean
  firstTab?: RefObject<HTMLButtonElement | null>
}) {
  const id = useId()
  const options = Object.keys(names) as T[]
  return <>
    <div className="choice-tabs" role="tablist" aria-label={label}>
      {options.map((option, index) => <button key={option} id={`${id}-${option}`} role="tab" type="button"
        ref={index === 0 ? firstTab : undefined} className={`button ${option === value ? 'primary' : 'secondary'}`}
        aria-controls={`${id}-panel`} aria-selected={option === value} tabIndex={option === value ? 0 : -1} disabled={disabled}
        onClick={() => onChange(option)} onKeyDown={(event) => {
          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
          const next = step ? options[(index + step + options.length) % options.length]
            : event.key === 'Home' ? options[0] : event.key === 'End' ? options[options.length - 1] : undefined
          if (!next) return
          event.preventDefault()
          onChange(next)
          document.getElementById(`${id}-${next}`)?.focus()
        }}>{names[option]}</button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${value}`}>{children}</div>
  </>
}

export function Modal({ title, description, children, onClose, busy = false, className = '', closeButton = true, initialFocus }: {
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
  className?: string
  closeButton?: boolean
  initialFocus?: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog?.showModal()
    initialFocus?.current?.focus()
    return () => {
      dialog?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [initialFocus])

  return <dialog ref={ref} className={`modal ${className}`} aria-labelledby={titleId}
    aria-describedby={description ? `${titleId}-description` : undefined}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
    <header className="modal-heading">
      <h2 id={titleId}>{title}</h2>
      {closeButton && <button className="button icon-button" type="button" aria-label="닫기" disabled={busy} onClick={onClose}>
        <Icon name="close" />
      </button>}
    </header>
    <div className="modal-body">
      {description && <p id={`${titleId}-description`} className="muted">{description}</p>}
      {children}
    </div>
  </dialog>
}
