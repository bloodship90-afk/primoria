import { useEffect, useRef, useState } from 'react'
import type { Member, Profile } from './lib/model'
import { EMPTY_SKILLS, orderedSkills, SKILL_IDS, SKILL_NAMES } from './lib/skills'
import { describeError, type ProfileStore, type ResourceStore } from './lib/store'
import { ResourceBoard } from './resource-board'
import { SkillIcon } from './skill-icon'
import { Icon } from './ui'

export function Dashboard({ profile, store, online, openSkills, openMembers }: {
  profile: Profile
  store: ResourceStore & Pick<ProfileStore, 'watchMembers'>
  online: boolean
  openSkills: () => void
  openMembers: () => void
}) {
  const resourceName = useRef<HTMLInputElement>(null)
  const skills = profile.skills ?? EMPTY_SKILLS
  const { mainSkillId, secondarySkillIds } = skills

  return <>
    <section className="expedition-hero">
      <div className="hero-content">
        <p className="hero-member"><Icon name="compass" />{profile.nickname}님의 기록</p>
        <h1>부족 대시보드</h1>
        <p>오늘 모을 자원을 공유하고 부족원의 스킬 레벨을 확인하세요.</p>
        <div className="hero-actions">
          <button className="button primary" type="button" disabled={!online} onClick={() => resourceName.current?.focus()}>
            <Icon name="resources" /> 자원 요청 쓰기
          </button>
          <button className="button secondary" type="button" onClick={openMembers}><Icon name="members" /> 부족원 레벨 보기</button>
        </div>
      </div>
    </section>
    <ResourceBoard store={store} nickname={profile.nickname} online={online} nameInput={resourceName} />
    <PrimarySkillRoster store={store} />
    <section className="panel dashboard-panel">
      <div className="section-heading"><h2>전문 분야</h2><button className="button plain" onClick={openSkills}>스킬 보기 <Icon name="chevron" /></button></div>
      <div className="dashboard-role">
        <span className="skill-badge main-badge"><Icon name="main" /> 주스킬</span>
        {mainSkillId ? <span className="skill-inline"><SkillIcon id={mainSkillId} level={skills.levels[mainSkillId]} role="main" />
          {SKILL_NAMES[mainSkillId]} <b>{skills.levels[mainSkillId]}</b></span>
          : <span className="muted">미설정</span>}
      </div>
      <div className="dashboard-role">
        <span className="skill-badge secondary-badge"><Icon name="secondary" /> 부스킬</span>
        {secondarySkillIds.length ? <div className="dashboard-secondary">
          {orderedSkills(secondarySkillIds).map((id) => <span key={id} className="skill-inline">
            <SkillIcon id={id} level={skills.levels[id]} role="secondary" />{SKILL_NAMES[id]} <b>{skills.levels[id]}</b></span>)}
        </div> : <span className="muted">미설정</span>}
      </div>
    </section>
  </>
}

type RosterState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; members: Member[] }

function PrimarySkillRoster({ store }: { store: Pick<ProfileStore, 'watchMembers'> }) {
  const [state, setState] = useState<RosterState>({ status: 'loading' })
  const [revision, setRevision] = useState(0)

  useEffect(() => store.watchMembers(
    (members) => setState({ status: 'ready', members: [...members].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko')) }),
    (error) => setState({ status: 'error', message: describeError(error, '주스킬 담당자를 불러오지 못했습니다.') }),
  ), [store, revision])

  return <section className="panel dashboard-panel specialist-panel" aria-labelledby="specialist-heading">
    <h2 id="specialist-heading"><Icon name="main" /> 스킬별 주스킬 담당자</h2>
    {state.status === 'loading' && <p className="muted" role="status">주스킬 담당자를 불러오는 중…</p>}
    {state.status === 'error' && <div className="notice danger">
      <p role="alert">{state.message}</p>
      <button className="button secondary" type="button" onClick={() => {
        setState({ status: 'loading' })
        setRevision((current) => current + 1)
      }}>다시 불러오기</button>
    </div>}
    {state.status === 'ready' && <dl className="specialist-grid">
      {SKILL_IDS.map((id) => {
        const assigned = state.members.filter(({ skills }) => skills?.mainSkillId === id)
        return <div className="specialist-card" key={id}>
          <dt className="skill-inline"><SkillIcon id={id} role={assigned.length ? 'main' : null} />{SKILL_NAMES[id]}</dt>
          <dd>{assigned.length ? <ul>{assigned.map((member) => <li key={member.uid}>{member.nickname}</li>)}</ul>
            : <span className="small muted">담당자 없음</span>}</dd>
        </div>
      })}
    </dl>}
  </section>
}
