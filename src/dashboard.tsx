import { useState } from 'react'
import { CraftBoard } from './craft-board'
import { isCraftSkill } from './lib/craft'
import type { Profile } from './lib/model'
import type { AccessRole, Store } from './lib/store'
import { NoticeBoard } from './notice-board'
import { ResourceBoard } from './resource-board'
import { Icon } from './ui'

export function Dashboard({ uid, profile, store, online, role }: {
  uid: string
  profile: Profile
  store: Store
  online: boolean
  role: AccessRole
}) {
  const [request, setRequest] = useState<'resource' | 'craft' | null>(null)
  const mainSkill = profile.skills?.mainSkillId
  const craftSkill = isCraftSkill(mainSkill) ? mainSkill : null
  const admin = role !== 'member'

  return <>
    <section className="expedition-hero">
      <div className="hero-content">
        <p className="hero-member"><Icon name="compass" />{profile.nickname}님의 기록</p>
        <h1>부족 대시보드</h1>
      </div>
    </section>
    <NoticeBoard store={store} admin={admin} online={online} />
    <div className="request-actions">
      <button className="button primary" type="button" aria-haspopup="dialog" disabled={!online} onClick={() => setRequest('resource')}>
        <Icon name="resources" /> 자원 요청
      </button>
      <button className="button secondary" type="button" aria-haspopup="dialog" disabled={!online} onClick={() => setRequest('craft')}>
        <Icon name="main" /> 제작 요청
      </button>
    </div>
    <ResourceBoard uid={uid} store={store} nickname={profile.nickname} online={online} admin={admin}
      requestOpen={request === 'resource'} onCloseRequest={() => setRequest(null)} />
    <CraftBoard store={store} nickname={profile.nickname} online={online} owner={role === 'owner'} mainSkill={craftSkill}
      requestOpen={request === 'craft'} onCloseRequest={() => setRequest(null)} />
  </>
}
