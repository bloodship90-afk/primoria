import tropical from './assets/islands/tropical.webp'
import desert from './assets/islands/desert.webp'
import tundra from './assets/islands/tundra.webp'
import snow from './assets/islands/snow.webp'
import swamp from './assets/islands/swamp.webp'
import volcano from './assets/islands/volcano.webp'
import { calculateIslandReach, ISLAND_THRESHOLDS } from './lib/islands'
import { RESISTANCE_NAMES, type Profile, type ResistanceId } from './lib/model'
import { Icon } from './ui'

const REGIONS = [
  { id: 'heat', name: '열대', image: tropical },
  { id: 'sun', name: '사막', image: desert },
  { id: 'cold', name: '툰드라', image: tundra },
  { id: 'wind', name: '설원', image: snow },
  { id: 'humidity', name: '늪', image: swamp },
  { id: 'volcanic', name: '화산', image: volcano },
] as const satisfies readonly { id: ResistanceId; name: string; image: string }[]

export function IslandBoard({ profile, onEdit }: { profile: Profile; onEdit: () => void }) {
  const village = profile.villageLevel
  return <>
    <div className="page-heading">
      <div><h1>불안정 섬</h1><p>내 개척도와 신체 저항으로 갈 수 있는 지수를 확인하세요.</p></div>
    </div>
    <section className="panel island-summary" aria-label="내 개척도">
      <div><Icon name="compass" /><span>빌리지 섬 개척도</span><strong>{village ?? '미입력'}</strong></div>
      <button className="button secondary compact" type="button" onClick={onEdit}>내 정보에서 수정</button>
    </section>
    <div className="island-grid">
      {REGIONS.map(({ id, name, image }) => {
        const resistance = profile.resistances?.[id]
        const { index, next } = calculateIslandReach(village ?? 0, resistance ?? 0)
        const heading = `island-${id}`
        return <article key={id} className="panel island-card" aria-labelledby={heading}>
          <header className="island-card-art">
            <img src={image} alt="" loading="lazy" decoding="async" />
            <h2 id={heading}>{name}</h2>
          </header>
          <div className="island-card-body">
            <dl className="island-levels">
              <div><dt>도달 가능 지수</dt><dd><strong>{index}</strong></dd></div>
              <div><dt>{RESISTANCE_NAMES[id]} 저항</dt><dd>{resistance === undefined ? '미입력' : `Lv. ${resistance}`}</dd></div>
            </dl>
            <div className="island-meter" aria-hidden="true">
              {ISLAND_THRESHOLDS.map((level) => <span key={level.index} data-reached={level.index <= index} />)}
            </div>
            {next ? <dl className="island-next">
              <dt>지수 {next.index}까지</dt>
              <dd>
                {next.villageNeeded > 0 && <span>개척도 +{next.villageNeeded}</span>}
                {next.resistanceNeeded > 0 && <span>{RESISTANCE_NAMES[id]} 저항 +{next.resistanceNeeded}</span>}
              </dd>
            </dl> : <p className="island-complete"><Icon name="check" /> 지수 6 조건 달성</p>}
          </div>
        </article>
      })}
    </div>
    <details className="panel island-rules">
      <summary>지수별 진입 조건</summary>
      <p className="small muted">지수 1은 기본으로 열립니다. 지수 2~6은 개척도와 필요 저항을 모두 충족해야 합니다.</p>
      <table>
        <thead><tr><th scope="col">지수</th><th scope="col">개척도</th><th scope="col">필요 저항</th><th scope="col">위키 권장 저항</th></tr></thead>
        <tbody>{ISLAND_THRESHOLDS.map(({ index, village, resistance, recommendedResistance }) => <tr key={index}>
          <th scope="row">{index}</th><td>{village || '—'}</td><td>{resistance || '—'}</td><td>{recommendedResistance}</td>
        </tr>)}</tbody>
      </table>
      <p className="small muted">지수가 높을수록 동물이 강해집니다. <a href="https://wiki.primoria-vn.com/world#index" target="_blank" rel="noreferrer">프리모리아 위키</a></p>
    </details>
  </>
}
