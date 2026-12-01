import { useEffect, useState } from 'react'
import { WEAPON_NAMES, type Member, type Profile, type WeaponId } from './lib/model'
import { SKILL_IDS, SKILL_NAMES } from './lib/skills'
import { describeError, type Store } from './lib/store'
import { NoticeBoard } from './notice-board'
import { ResourceBoard } from './resource-board'
import { SkillIcon } from './skill-icon'
import { Icon } from './ui'

export function Dashboard({ uid, profile, store, online, admin }: {
  uid: string
  profile: Profile
  store: Store
  online: boolean
  admin: boolean
}) {
  return <>
    <section className="expedition-hero">
      <div className="hero-content">
        <p className="hero-member"><Icon name="compass" />{profile.nickname}님의 기록</p>
        <h1>부족 대시보드</h1>
      </div>
    </section>
    <NoticeBoard store={store} admin={admin} online={online} />
    <ResourceBoard uid={uid} store={store} nickname={profile.nickname} online={online} admin={admin} />
    <DashboardRosters store={store} />
  </>
}

type RosterState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; members: Member[] }

function DashboardRosters({ store }: { store: Store }) {
  const [state, setState] = useState<RosterState>({ status: 'loading' })
  const [revision, setRevision] = useState(0)

  useEffect(() => store.watchMembers(
    (members) => setState({ status: 'ready', members: [...members].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko')) }),
    (error) => setState({ status: 'error', message: describeError(error, '부족원 명단을 불러오지 못했습니다.') }),
  ), [store, revision])

  return <><section className="panel dashboard-panel specialist-panel" aria-labelledby="specialist-heading">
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
          <dd><MemberNames members={assigned} empty="담당자 없음" /></dd>
        </div>
      })}
    </dl>}
  </section>
  {state.status === 'ready' && <WeaponRoster members={state.members} />}
  </>
}

function MemberNames({ members, empty }: { members: Member[]; empty: string }) {
  return members.length ? <ul className="roster-names">{members.map(({ uid, nickname }) => <li key={uid}>{nickname}</li>)}</ul>
    : <span className="small muted">{empty}</span>
}

const weaponIds = Object.keys(WEAPON_NAMES) as WeaponId[]

function WeaponRoster({ members }: { members: Member[] }) {
  return <section className="panel dashboard-panel specialist-panel" aria-labelledby="weapon-roster-heading">
    <h2 id="weapon-roster-heading"><Icon name="members" /> 부족원 주무기</h2>
    <dl className="weapon-grid">
      {weaponIds.map((id) => <div className="specialist-card" key={id}>
        <dt>{WEAPON_NAMES[id]}</dt>
        <dd><MemberNames members={members.filter((member) => member.primaryWeaponId === id)} empty="없음" /></dd>
      </div>)}
    </dl>
  </section>
}
