import { useState, type FormEvent, type ReactNode } from 'react'
import { isWeaponId, WEAPON_NAMES, type Change, type Member, type WeaponId } from './lib/model'
import {
  EMPTY_SKILLS, isSkillId, MAX_LEVEL, orderedSkills, SKILL_IDS, SKILL_LEVELS, SKILL_NAMES, SKILL_STEP,
  specialtyError, summarizeSkills, summarizeTribeSkills, type SkillChange, type SkillFilter, type SkillId, type Skills,
} from './lib/skills'
import { SkillIcon, type SkillRole } from './skill-icon'
import { Icon, Modal } from './ui'

const formatGrowth = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })

function SkillOptions({ exclude = [] }: { exclude?: readonly (SkillId | '')[] }) {
  return SKILL_IDS.filter((id) => !exclude.includes(id)).map((id) => <option key={id} value={id}>{SKILL_NAMES[id]}</option>)
}

function LevelOptions({ withUnit = false }: { withUnit?: boolean }) {
  return SKILL_LEVELS.map((level) => <option key={level} value={level}>{level}{withUnit && '레벨'}</option>)
}

function skillRole(skills: Skills, id: SkillId) {
  return skills.mainSkillId === id ? 'main' : skills.secondarySkillIds.includes(id) ? 'secondary' : null
}

function SkillStepButton({ id, level, increase, onLevel }: {
  id: SkillId
  level: number
  increase?: boolean
  onLevel: (level: number) => void
}) {
  const next = level + (increase ? SKILL_STEP : -SKILL_STEP)
  return <button type="button" className="button secondary"
    aria-label={`${SKILL_NAMES[id]} 5레벨 ${increase ? '올리기' : '내리기'}`}
    disabled={next < 0 || next > MAX_LEVEL} onClick={() => onLevel(next)}>{increase ? '+' : '−'}</button>
}

function SpecialtiesForm({ skills, onChange }: { skills: Skills; onChange: (change: SkillChange) => void }) {
  const savedSecondary = orderedSkills(skills.secondarySkillIds)
  const [main, setMain] = useState<SkillId | ''>(skills.mainSkillId ?? '')
  const [slots, setSlots] = useState<[SkillId | '', SkillId | '']>([
    savedSecondary[0] ?? '', savedSecondary[1] ?? '',
  ])
  const [error, setError] = useState('')
  const secondary = slots.filter(isSkillId)
  const orderedSecondary = orderedSkills(secondary)
  const dirty = (main || null) !== skills.mainSkillId
    || orderedSecondary.length !== savedSecondary.length
    || orderedSecondary.some((skillId, index) => skillId !== savedSecondary[index])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dirty) return
    const issue = specialtyError(main, secondary)
    if (issue || !isSkillId(main)) {
      setError(issue ?? '주스킬을 하나 선택해 주세요.')
      return
    }
    setError('')
    setSlots([orderedSecondary[0], orderedSecondary[1] ?? ''])
    onChange({ type: 'skill-specialties', mainSkillId: main, secondarySkillIds: orderedSecondary })
  }

  return (
    <section className="panel specialties-panel" aria-labelledby="specialties-heading">
      <h2 id="specialties-heading">전문 분야 설정</h2>
      <form className="specialties-content" onSubmit={submit}>
        <p className="muted small">레벨에 관계없이 주스킬 1개와 부스킬 1~2개를 선택하세요.</p>
        <div className="specialty-fields">
          <label><span className="specialty-field-label">주스킬{main && <SkillIcon id={main} role="main" level={skills.levels[main]} />}</span>
            <select value={main} onChange={(event) => {
              const pick = event.target.value
              setMain(isSkillId(pick) ? pick : '')
              setSlots(([one, two]) => [one === pick ? '' : one, two === pick ? '' : two])
              setError('')
            }}>
              <option value="">선택해 주세요</option>
              <SkillOptions />
            </select>
          </label>
          {slots.map((slot, index) => (
            <label key={index}><span className="specialty-field-label">부스킬 {index + 1}
              {slot && <SkillIcon id={slot} role="secondary" level={skills.levels[slot]} />}</span>
              <select value={slot} onChange={(event) => {
                const pick = event.target.value
                const value = isSkillId(pick) ? pick : ''
                setSlots(([one, two]) => index === 0 ? [value, two] : [one, value])
                setError('')
              }}>
                <option value="">선택해 주세요</option>
                <SkillOptions exclude={[main, slots[1 - index]]} />
              </select>
            </label>
          ))}
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="button primary" disabled={!dirty}>전문 분야 적용</button>
      </form>
    </section>
  )
}

export function SkillBoard({ skills, primaryWeaponId, onChange, feedback }: {
  skills: Skills
  primaryWeaponId: WeaponId | null
  onChange: (change: Change) => void
  feedback: ReactNode
}) {
  const [editing, setEditing] = useState<SkillId | null>(null)
  const summary = summarizeSkills(skills)
  return (
    <>
      <div className="page-heading">
        <div><h1>내 스킬</h1><p>카드 아래 +/−로 5레벨씩 조정하거나, 카드를 눌러 레벨을 직접 선택하세요.</p></div>
      </div>
      <dl className="statistics skill-summary" aria-label="내 스킬 요약">
        <div className="stat total"><dt>만렙 스킬</dt><dd>{summary.maxCount}<span>/ {SKILL_IDS.length}</span></dd></div>
        <div className="stat"><dt>평균 레벨</dt><dd>{formatGrowth.format(summary.average)}</dd></div>
        <div className="stat"><dt>전체 성장률</dt><dd>{formatGrowth.format(summary.percent)}<span>%</span></dd></div>
        <div className="stat"><dt>주스킬</dt><dd className="summary-specialty">{skills.mainSkillId
          ? SKILL_NAMES[skills.mainSkillId] : '미설정'}</dd></div>
        <div className="stat"><dt>부스킬</dt><dd className="summary-specialty">{skills.secondarySkillIds.length
          ? orderedSkills(skills.secondarySkillIds).map((skillId) => SKILL_NAMES[skillId]).join(' · ') : '미설정'}</dd></div>
      </dl>
      <div className="panel primary-weapon-panel">
        <label className="primary-weapon-field">
          <span>주무기</span>
          <select aria-label="주무기" value={primaryWeaponId ?? ''} onChange={(event) => {
            const pick = event.target.value
            if (pick === '' || isWeaponId(pick)) onChange({ type: 'primary-weapon', weaponId: pick || null })
          }}>
            <option value="">미설정</option>
            {Object.entries(WEAPON_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      <SpecialtiesForm skills={skills} onChange={onChange} />
      <section className="skill-collection" aria-labelledby="skill-list-heading">
        <h2 id="skill-list-heading">스킬 레벨</h2>
        <div className="skill-grid">
          {SKILL_IDS.map((id) => {
            const name = SKILL_NAMES[id]
            const level = skills.levels[id]
            const maxed = level === MAX_LEVEL
            const role = skillRole(skills, id)
            const percent = Math.round((level / MAX_LEVEL) * 100)
            const setLevel = (next: number) => onChange({ type: 'skill-level', skillId: id, level: next })
            return (
              <article className={`skill-card${maxed ? ' skill-max' : ''}`} aria-label={name} key={id}>
                <button className="skill-tile" type="button" onClick={() => setEditing(id)}
                  aria-label={`${name} 레벨 편집`} aria-haspopup="dialog" aria-describedby={`skill-summary-${id}`}>
                  <span className="visually-hidden" id={`skill-summary-${id}`}>
                    {level}레벨, 성장률 {percent}%{maxed && ', 만렙'}{role && (role === 'main' ? ', 주스킬' : ', 부스킬')}
                  </span>
                  <span className="skill-tile-top">
                    <SkillIcon id={id} level={level} role={role} />
                    <span className="skill-tile-meter">
                      <span className="skill-level-heading"><strong>{level}<small>레벨</small></strong>
                        <span>{percent}%</span>
                      </span>
                      <progress aria-label={`${name} 성장률`} value={level} max={MAX_LEVEL} />
                    </span>
                  </span>
                  <span className="skill-tile-label">
                    <span className="skill-title">{name}</span>
                    <span className="skill-tile-tags">
                      {role && <span className={`skill-badge ${role}-badge`}>
                        <Icon name={role} />{role === 'main' ? '주스킬' : '부스킬'}
                      </span>}
                      {maxed && <span className="skill-badge max-badge">MAX</span>}
                    </span>
                  </span>
                </button>
                <div className="skill-card-steps">
                  <SkillStepButton id={id} level={level} onLevel={setLevel} />
                  <SkillStepButton id={id} level={level} onLevel={setLevel} increase />
                </div>
              </article>
            )
          })}
        </div>
      </section>
      {editing && <SkillEditor id={editing} level={skills.levels[editing]} role={skillRole(skills, editing)} onClose={() => setEditing(null)}
        onLevel={(level) => onChange({ type: 'skill-level', skillId: editing, level })} feedback={feedback} />}
    </>
  )
}

function SkillEditor({ id, level, role, onLevel, onClose, feedback }: {
  id: SkillId
  level: number
  role: SkillRole | null
  onLevel: (level: number) => void
  onClose: () => void
  feedback: ReactNode
}) {
  const name = SKILL_NAMES[id]
  const maxed = level === MAX_LEVEL
  return <Modal title={`${name} 레벨 편집`} className="level-modal" onClose={onClose}>
    <div className={`editor-meter${maxed ? ' skill-max' : ''}`}>
      <SkillIcon id={id} level={level} role={role} />
      <div>
        <div className="skill-level-heading"><strong>{level}<small>레벨</small></strong>
          {maxed && <span className="skill-badge max-badge">MAX</span>}
        </div>
        <progress value={level} max={MAX_LEVEL} aria-label={`${name} 성장률`} />
      </div>
    </div>
    <p className="muted small editor-hint">레벨은 5단위로 변경되며 선택 즉시 저장됩니다.</p>
    <div className="skill-stepper">
      <SkillStepButton id={id} level={level} onLevel={onLevel} />
      <select aria-label={`${name} 레벨 선택`} value={level}
        onChange={(event) => { const next = Number(event.target.value); if (next !== level) onLevel(next) }}>
        <LevelOptions withUnit />
      </select>
      <SkillStepButton id={id} level={level} onLevel={onLevel} increase />
    </div>
    <div className="editor-footer">{feedback}<button type="button" className="button primary" onClick={onClose}>완료</button></div>
  </Modal>
}

export const DEFAULT_SKILL_FILTER: SkillFilter = { id: '', role: '', minimum: 0, max: '' }

export function SkillFilters({ filter, onChange }: { filter: SkillFilter; onChange: (filter: SkillFilter) => void }) {
  return (
    <details className="disclosure skill-filter">
      <summary>스킬 필터{filter.id && <span className="skill-badge main-badge skill-inline"><SkillIcon id={filter.id} />{SKILL_NAMES[filter.id]}</span>}</summary>
      <div className="skill-filter-fields">
        <label>스킬 종류
          <select value={filter.id} onChange={(event) => {
            const pick = event.target.value
            onChange(isSkillId(pick) ? { ...filter, id: pick } : DEFAULT_SKILL_FILTER)
          }}>
            <option value="">전체 스킬</option>
            <SkillOptions />
          </select>
        </label>
        <label>스킬 역할
          <select value={filter.role} disabled={!filter.id}
            onChange={(event) => onChange({ ...filter, role: event.target.value })}>
            <option value="">모든 역할</option>
            <option value="main">주스킬</option>
            <option value="secondary">부스킬</option>
            <option value="not-main">주스킬 아님</option>
            <option value="not-secondary">부스킬 아님</option>
            <option value="unassigned">전문 분야 미지정</option>
          </select>
        </label>
        <label>최소 스킬 레벨
          <select value={filter.minimum} disabled={!filter.id}
            onChange={(event) => onChange({ ...filter, minimum: Number(event.target.value) })}>
            <LevelOptions withUnit />
          </select>
        </label>
        <label>만렙 여부
          <select value={filter.max} disabled={!filter.id} onChange={(event) => onChange({ ...filter, max: event.target.value })}>
            <option value="">전체</option>
            <option value="max">만렙</option>
            <option value="below-max">만렙 미달</option>
          </select>
        </label>
      </div>
    </details>
  )
}

export function MemberSkillStrip({ member, highlighted }: { member: Member; highlighted: SkillId | '' }) {
  const skills = member.skills ?? EMPTY_SKILLS
  return <div className="member-skill-strip" role="group" aria-label={`${member.nickname} 스킬 레벨`}>
    {SKILL_IDS.map((id) => {
      const level = skills.levels[id]
      const role = skillRole(skills, id)
      const label = `${SKILL_NAMES[id]} ${level}레벨${role ? role === 'main' ? ', 주스킬' : ', 부스킬' : ''}`
      return <span key={id} className="member-skill-cell" role="img" aria-label={label} title={label}
        data-role={role ?? undefined} data-max={level === MAX_LEVEL || undefined}
        data-highlighted={highlighted === id || undefined}>
        <span className="compact-skill-icon">
          <SkillIcon id={id} level={level} role={role} />{role && <Icon name={role} />}
        </span>
        <strong>{level}</strong>
      </span>
    })}
  </div>
}

function MemberSkills({ member }: { member: Member }) {
  const skills = member.skills ?? EMPTY_SKILLS
  const { mainSkillId, secondarySkillIds, levels } = skills
  const { maxCount } = summarizeSkills(skills)
  const display = (id: SkillId) => `${SKILL_NAMES[id]} ${levels[id]}레벨`
  return (
    <div className="member-skill-summary">
      <div className="member-role"><span className="skill-badge main-badge"><Icon name="main" />주스킬</span>
        {mainSkillId ? <span className="skill-inline"><SkillIcon id={mainSkillId} level={levels[mainSkillId]} role="main" />{display(mainSkillId)}</span> : <span className="muted">미설정</span>}
      </div>
      <div className="member-role"><span className="skill-badge secondary-badge"><Icon name="secondary" />부스킬</span>
        {secondarySkillIds.length ? orderedSkills(secondarySkillIds).map((id) => <span className="skill-inline" key={id}>
          <SkillIcon id={id} level={levels[id]} role="secondary" />{display(id)}</span>)
          : <span className="muted">미설정</span>}
      </div>
      <div className="member-role"><span className={`skill-badge${maxCount ? ' max-badge' : ''}`}>만렙</span>{maxCount}개</div>
    </div>
  )
}

export function MemberDetail({ member, onClose }: { member: Member; onClose: () => void }) {
  const skills = member.skills ?? EMPTY_SKILLS
  const { levels } = skills
  const { average, percent } = summarizeSkills(skills)
  return <Modal title={member.nickname} className="member-modal" onClose={onClose}>
    <section className="member-dossier" aria-label="부족원 전문 분야">
      <span className="avatar dossier-avatar">{skills.mainSkillId
        ? <SkillIcon id={skills.mainSkillId} level={levels[skills.mainSkillId]} role="main" /> : <Icon name="profile" />}</span>
      <MemberSkills member={member} />
      <dl className="dossier-stats">
        <div><dt>평균 레벨</dt><dd>{formatGrowth.format(average)}</dd></div>
        <div><dt>전체 성장률</dt><dd>{formatGrowth.format(percent)}%</dd></div>
      </dl>
    </section>
    <h3 className="dossier-heading">전체 스킬</h3>
    <dl className="member-levels">
      {SKILL_IDS.map((id) => <div key={id} className={levels[id] === MAX_LEVEL ? 'member-level-max' : undefined}>
        <dt><SkillIcon id={id} level={levels[id]} role={skillRole(skills, id)} />{SKILL_NAMES[id]}</dt>
        <dd><strong>{levels[id]}</strong>레벨</dd>
      </div>)}
    </dl>
  </Modal>
}

export function TribeSkillStats({ members }: { members: Member[] }) {
  const rows = summarizeTribeSkills(members)
  const total = new Set(members.map(({ uid }) => uid)).size
  const series = [
    { id: 'main', label: '주스킬', title: '주스킬 배정', icon: 'main' },
    { id: 'secondary', label: '부스킬', title: '부스킬 배정', icon: 'secondary' },
    { id: 'max', label: '만렙', title: '만렙 달성', icon: 'skills' },
  ] as const
  return (
    <>
      <dl className="statistics tribe-totals">
        <div className="stat"><dt><Icon name="members" /> 전체 부족원</dt><dd>{total}<span>명</span></dd></div>
        {series.map(({ id, title, icon }) => <div className={`stat chart-key-${id}`} key={id}>
          <dt><Icon name={icon} /> {title}</dt><dd>{rows.reduce((sum, row) => sum + row[id], 0)}<span>건</span></dd>
        </div>)}
      </dl>
      <section className="panel tribe-skills" aria-labelledby="tribe-skills-heading">
        <div className="section-heading"><h2 id="tribe-skills-heading">스킬별 인원 분포</h2><span className="small muted">전체 {total}명 기준</span></div>
        <table aria-label="스킬별 부족원 집계">
          <thead><tr><th scope="col">스킬</th>{series.map(({ id, label }) =>
            <th key={id} scope="col" className={`chart-key-${id}`}>{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => <tr key={row.id}>
              <th scope="row"><span className="skill-inline"><SkillIcon id={row.id} />{SKILL_NAMES[row.id]}</span></th>
              {series.map(({ id, label }) => <td key={id} className={`chart-key-${id}`}>
                <span className="chart-count">{row[id]}<small>명</small></span>
                <progress value={row[id]} max={total || 1} aria-label={`${SKILL_NAMES[row.id]} ${label} 인원`} />
              </td>)}
            </tr>)}
          </tbody>
        </table>
      </section>
    </>
  )
}
