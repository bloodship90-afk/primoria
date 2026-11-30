import { useEffect, useState } from 'react'
import { WEAPON_NAMES, type Member, type Profile, type WeaponId } from './lib/model'
import { SKILL_IDS, SKILL_NAMES } from './lib/skills'
import { describeError, type Store } from './lib/store'
import { ResourceBoard } from './resource-board'
import { SkillIcon } from './skill-icon'
import { Icon } from './ui'

export function Dashboard({ profile, store, online, admin }: {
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
    <ResourceBoard store={store} nickname={profile.nickname} online={online} admin={admin} />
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
  const [selection, setSelected] = useState<WeaponId | null>(null)
  const selected = selection ?? weaponIds.find((id) => members.some((member) => member.primaryWeaponId === id)) ?? weaponIds[0]

  return <section className="panel dashboard-panel specialist-panel" aria-labelledby="weapon-roster-heading">
    <h2 id="weapon-roster-heading"><Icon name="members" /> 부족원 주무기</h2>
    <div className="weapon-tabs" role="tablist" aria-label="무기 종류">
      {weaponIds.map((id, index) => <button key={id} id={`weapon-tab-${id}`} type="button" role="tab"
        aria-selected={id === selected} aria-controls={`weapon-roster-${id}`} tabIndex={id === selected ? 0 : -1}
        onClick={() => setSelected(id)} onKeyDown={(event) => {
          const last = weaponIds.length - 1
          const positions: Record<string, number> = { ArrowLeft: (index + last) % weaponIds.length,
            ArrowRight: (index + 1) % weaponIds.length, Home: 0, End: last }
          if (!Object.hasOwn(positions, event.key)) return
          event.preventDefault()
          const next = weaponIds[positions[event.key]]
          setSelected(next)
          document.getElementById(`weapon-tab-${next}`)?.focus()
        }}>{WEAPON_NAMES[id]}</button>)}
    </div>
    {weaponIds.map((id) => <div key={id} id={`weapon-roster-${id}`} className="weapon-roster" role="tabpanel"
      aria-labelledby={`weapon-tab-${id}`} tabIndex={0} hidden={id !== selected}>
      {id === selected && <MemberNames members={members.filter((member) => member.primaryWeaponId === id)} empty="이 무기를 선택한 부족원이 없습니다." />}
    </div>)}
  </section>
}
