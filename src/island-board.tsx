import { useEffect, useState } from 'react'
import tropical from './assets/islands/tropical.webp'
import desert from './assets/islands/desert.webp'
import tundra from './assets/islands/tundra.webp'
import snow from './assets/islands/snow.webp'
import swamp from './assets/islands/swamp.webp'
import volcano from './assets/islands/volcano.webp'
import { groupMembersByArchipelago, ISLAND_THRESHOLDS } from './lib/islands'
import { RESISTANCE_NAMES, type Member, type ResistanceId } from './lib/model'
import { describeError, type Store } from './lib/store'
import { ChoiceTabs, Icon } from './ui'

const REGIONS: Record<ResistanceId, string> = {
  heat: '열대', sun: '사막', cold: '툰드라', wind: '설원', humidity: '늪', volcanic: '화산',
}
const REGION_IMAGES: Record<ResistanceId, string> = {
  heat: tropical, sun: desert, cold: tundra, wind: snow, humidity: swamp, volcanic: volcano,
}

export function IslandBoard({ store }: { store: Store }) {
  const [region, setRegion] = useState<ResistanceId>('heat')
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => store.watchMembers(setMembers, (cause) => {
    setError(describeError(cause, '부족원 현황을 불러올 수 없습니다.'))
  }), [store, revision])

  const roster = members ? groupMembersByArchipelago(members, region) : null
  const name = REGIONS[region]
  return <>
    <div className="page-heading">
      <div><h1>불안정 군도 현황</h1><p>부족원별로 도달할 수 있는 가장 높은 군도를 표시합니다.</p></div>
    </div>
    <div className="island-board">
      <ChoiceTabs label="지역 선택" names={REGIONS} value={region} onChange={setRegion}>
        <div className="panel island-region">
          <header className="island-region-art">
            <img key={region} src={REGION_IMAGES[region]} alt="" decoding="async" />
            <div><h2>{name}</h2><p>{RESISTANCE_NAMES[region]} 저항 기준</p></div>
          </header>
          {error ? <div className="notice danger island-load-error">
            <p role="alert">{error}</p>
            <button className="button secondary compact" type="button" onClick={() => {
              setError('')
              setMembers(null)
              setRevision((value) => value + 1)
            }}><Icon name="refresh" />다시 확인</button>
          </div> : !roster ? <p className="empty" role="status">부족원 현황을 불러오는 중…</p> : <>
            <table className="island-roster" aria-label={`${name} 군도별 부족원`}>
              <thead><tr>{ISLAND_THRESHOLDS.map(({ index }, column) => <th key={index} scope="col">
                <strong>{index}<span>군도</span></strong>
                <small>{roster.groups[column].length}명</small>
              </th>)}</tr></thead>
              <tbody><tr>{roster.groups.map((group, column) => <td key={ISLAND_THRESHOLDS[column].index}>
                {group.length ? <ul>{group.map((member) => <li key={member.uid}>{member.nickname}</li>)}</ul>
                  : <span className="island-empty" aria-hidden="true">—</span>}
              </td>)}</tr></tbody>
            </table>
            <section className="island-missing" aria-labelledby="island-missing-title">
              <h3 id="island-missing-title">미입력 {roster.missing.length}명</h3>
              {roster.missing.length > 0 && <ul>{roster.missing.map((member) => <li key={member.uid}>{member.nickname}</li>)}</ul>}
            </section>
          </>}
        </div>
      </ChoiceTabs>
    </div>
    <details className="panel island-rules">
      <summary>군도별 진입 조건</summary>
      <p className="small muted">1군도는 기본으로 열립니다. 2~6군도는 개척도와 지역별 필요 저항을 모두 충족해야 합니다.</p>
      <table>
        <thead><tr><th scope="col">군도</th><th scope="col">개척도</th><th scope="col">필요 저항</th><th scope="col">위키 권장 저항</th></tr></thead>
        <tbody>{ISLAND_THRESHOLDS.map(({ index, village, resistance, recommendedResistance }) => <tr key={index}>
          <th scope="row">{index}</th><td>{village || '—'}</td><td>{resistance || '—'}</td><td>{recommendedResistance}</td>
        </tr>)}</tbody>
      </table>
      <p className="small muted"><a href="https://wiki.primoria-vn.com/world#index" target="_blank" rel="noreferrer">프리모리아 위키</a></p>
    </details>
  </>
}
