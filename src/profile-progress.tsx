import { useState } from 'react'
import {
  isProgressLevel, MAX_RESISTANCE_LEVEL, MAX_VILLAGE_LEVEL, RESISTANCE_IDS, RESISTANCE_NAMES,
  type Change, type Member, type Profile, type ResistanceId,
} from './lib/model'

function ResistanceInput({ id, level, onLevel }: { id: ResistanceId; level?: number; onLevel: (level: number) => void }) {
  const [draft, setDraft] = useState(level?.toString() ?? '')
  const [invalid, setInvalid] = useState(false)
  const inputId = `resistance-${id}`

  function save(input: HTMLInputElement) {
    if (input.validity.valid && input.value === '') {
      setDraft(level?.toString() ?? '')
      setInvalid(false)
      return
    }
    const next = input.valueAsNumber
    const valid = input.validity.valid && isProgressLevel(next, MAX_RESISTANCE_LEVEL)
    setInvalid(!valid)
    if (!valid) return
    setDraft(String(next))
    if (next !== level) onLevel(next)
  }

  return <div className="resistance-field">
    <label htmlFor={inputId}>{RESISTANCE_NAMES[id]} 저항</label>
    <div className="resistance-input">
      <input id={inputId} type="number" inputMode="numeric" enterKeyHint="done" min={0} max={MAX_RESISTANCE_LEVEL} step={1}
        value={draft} placeholder="미입력" aria-invalid={invalid || undefined} aria-describedby={invalid ? `${inputId}-error` : undefined}
        onChange={(event) => { setDraft(event.target.value); setInvalid(false) }} onBlur={(event) => save(event.currentTarget)}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
      <span aria-hidden="true">Lv.</span>
    </div>
    {invalid && <p id={`${inputId}-error`} className="error-text small" role="alert">0~{MAX_RESISTANCE_LEVEL} 정수</p>}
  </div>
}

export function ProfileProgress({ profile, onChange }: { profile: Profile; onChange: (change: Change) => void }) {
  const village = profile.villageLevel ?? 0
  return <>
    <section className="panel village-panel" aria-labelledby="village-heading">
      <h2 id="village-heading">빌리지 섬 개척도</h2>
      <div className="village-steps">
        <button type="button" className="button secondary" aria-label="개척도 1 내리기" disabled={village === 0}
          onClick={() => onChange({ type: 'village-level', level: village - 1 })}>−</button>
        <output className="village-level" aria-label="개척도"><strong>{village}</strong><small> / {MAX_VILLAGE_LEVEL}</small></output>
        <button type="button" className="button secondary" aria-label="개척도 1 올리기" disabled={village === MAX_VILLAGE_LEVEL}
          onClick={() => onChange({ type: 'village-level', level: village + 1 })}>+</button>
      </div>
    </section>
    <section className="panel resistance-panel" aria-labelledby="resistance-heading">
      <h2 id="resistance-heading">신체 저항</h2>
      <div className="resistance-fields">
        {RESISTANCE_IDS.map((id) => <ResistanceInput key={id} id={id} level={profile.resistances?.[id]}
          onLevel={(level) => onChange({ type: 'resistance-level', id, level })} />)}
      </div>
    </section>
  </>
}

export function MemberProgress({ member }: { member: Member }) {
  return <dl className="member-progress" aria-label={`${member.nickname} 개척도 및 저항`}>
    <div className="member-village"><dt title="빌리지 섬 개척도">개척도</dt><dd>{member.villageLevel ?? '—'}</dd></div>
    {RESISTANCE_IDS.map((id) => <div key={id}>
      <dt title={`${RESISTANCE_NAMES[id]} 저항`}>{RESISTANCE_NAMES[id]}</dt><dd>{member.resistances?.[id] ?? '—'}</dd>
    </div>)}
  </dl>
}
