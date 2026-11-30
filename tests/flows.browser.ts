import { expect, test, type Page } from '@playwright/test'
import { resourceDayStart } from '../src/lib/resources'

const skillOrder = ['생존', '채집', '도축', '가공', '무기/도구 제작', '옷 제작', '건설', '요리', '근접전', '궁술', '방어', '농사']

const consoleErrors = new WeakMap<Page, string[]>()

test.beforeEach(({ page }) => {
  const errors: string[] = []
  consoleErrors.set(page, errors)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
})
test.afterEach(({ page }) => expect(consoleErrors.get(page)).toEqual([]))

async function startDemo(page: Page, nickname: string) {
  await page.goto('/')
  await expect(page.getByText('로컬 데모', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '데모로 시작' }).click()
  await page.getByLabel('게임 닉네임').fill(nickname)
  await page.getByRole('button', { name: '저장하고 시작' }).click()
}

async function navigate(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('a new member registers and restores their profile without the career menu', async ({ page }) => {
  await startDemo(page, '   ')
  await expect(page.getByRole('alert')).toHaveText('게임 닉네임을 입력해 주세요.')
  await page.getByLabel('게임 닉네임').fill('잎'.repeat(25))
  await page.getByRole('button', { name: '저장하고 시작' }).click()
  await expect(page.getByRole('alert')).toHaveText('닉네임은 24자 이하로 입력해 주세요.')
  await page.getByLabel('게임 닉네임').fill('  새싹  ')
  await page.getByRole('button', { name: '저장하고 시작' }).click()
  await expect(page.getByRole('heading', { name: '부족 대시보드' })).toBeVisible()
  await expect(page.getByRole('button', { name: '내 진로', exact: true })).toHaveCount(0)

  await navigate(page, '내 정보')
  await expect(page.getByLabel('게임 닉네임')).toHaveValue('새싹')
  await page.getByLabel('게임 닉네임').fill('들꽃')
  await page.getByRole('button', { name: '닉네임 저장' }).click()
  await expect(page.getByText('저장 완료', { exact: true })).toBeVisible()
  await expectNoOverflow(page)
  await navigate(page, '로그아웃')
  await navigate(page, '데모로 시작')
  await expect(page.getByText('들꽃님의 기록', { exact: true })).toBeVisible()
})

test('today’s resource catalog and requests sync across tabs and remain correct after sign-in', async ({ page }, testInfo) => {
  await page.addInitScript((today) => {
    const key = 'durango-resource-demo:requests:v1'
    if (localStorage.getItem(key) !== null) return
    const legacy = { category: '재료', quantity: 1, requester: '우나', status: 'requested' }
    localStorage.setItem(key, JSON.stringify([
      { ...legacy, id: 'old', name: '어제 자원', createdAt: today - 1 },
      { ...legacy, id: 'legacy', name: '기존 요청', status: 'completed', createdAt: today },
      { ...legacy, id: 'cancelled', name: '숨겨진 요청', status: 'cancelled', createdAt: today },
    ]))
  }, resourceDayStart())
  await startDemo(page, '우나')
  await expect(page.getByText('어제 자원')).toHaveCount(0)
  await expect(page.getByText('숨겨진 요청')).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: '기존 요청' })).toContainText('레벨 무관')
  await navigate(page, '자원 요청 쓰기')
  await expect(page.getByLabel('자원 이름')).toBeFocused()

  const category = page.getByLabel('자원 종류', { exact: true })
  const level = page.getByLabel('희망 레벨')
  const addCategory = '＋ 종류 추가'
  await expect(category.locator('option')).toHaveText(['종류 선택', '뼈', '갈비뼈', '뼈기둥', '머리뼈', '진액', '열매', '통나무', '나무가지', '기타', addCategory])
  await expect(level).toHaveValue('60')
  await expect(level.locator('option')).toHaveText(['레벨 무관', '45레벨 이상', '50레벨 이상', '55레벨 이상', '60레벨'])
  await category.selectOption({ label: '통나무' })
  await page.getByLabel('수량').fill('0')
  await expect(page.getByLabel('요청자')).toHaveValue('우나')
  await expect(page.getByLabel('요청자')).toHaveAttribute('readonly', '')
  await navigate(page, '요청 추가')
  await expect(page.getByRole('alert')).toContainText('수량은 1 이상의 정수')
  await category.selectOption({ label: addCategory })
  const dialog = page.getByRole('dialog', { name: '자원 종류 추가' })
  const newCategory = dialog.getByLabel('새 자원 종류')
  const saveCategory = dialog.getByRole('button', { name: '종류 추가', exact: true })
  await expect(newCategory).toBeFocused()
  await newCategory.fill(' 뼈 ')
  await saveCategory.click()
  await expect(dialog.getByRole('alert')).toHaveText('이미 등록된 자원 종류입니다.')
  await page.keyboard.press('Escape')
  await expect(category.locator('option:checked')).toHaveText('통나무')

  const teammate = await page.context().newPage()
  try {
    await teammate.goto('/')
    await expect(teammate.getByText('기존 요청')).toBeVisible()
    await page.getByLabel('수량').fill('100')
    await navigate(page, '요청 추가')
    const ownRow = page.getByRole('listitem').filter({ hasText: '통나무' })
    const otherRow = teammate.getByRole('listitem').filter({ hasText: '통나무' })
    await expect(otherRow).toContainText('100개')
    await expect(otherRow).toContainText('우나')
    await expect(otherRow.getByText('Lv.60', { exact: true })).toHaveCSS('color', 'rgb(226, 200, 135)')
    await expect(page.getByLabel('자원 이름')).toHaveValue('')

    await category.selectOption({ label: addCategory })
    await newCategory.fill(' 버섯 ')
    await saveCategory.click()
    await expect(dialog).toHaveCount(0)
    await expect(category.locator('option:checked')).toHaveText('버섯')
    const teammateCatalog = teammate.getByLabel('자원 종류', { exact: true }).locator('option').filter({ hasText: /^버섯$/ })
    await expect(teammateCatalog).toHaveCount(1)
    await page.getByLabel('자원 이름').fill('  송이  ')
    await level.selectOption('55')
    await page.getByLabel('수량').fill('30')
    await navigate(page, '요청 추가')
    const mushroom = page.getByRole('listitem').filter({ hasText: '송이' })
    await expect(mushroom).toContainText('버섯')
    await expect(mushroom.getByText('Lv.55 이상')).toHaveCSS('color', 'rgb(198, 201, 187)')
    await expect(level).toHaveValue('60')
    await expect(page.getByText('수집할 요청 2개 · 총 130개')).toBeVisible()

    await otherRow.getByRole('checkbox', { name: '통나무 완료' }).check()
    await expect(ownRow.getByRole('checkbox', { name: '통나무 완료' })).toBeChecked()
    await expect(ownRow.getByText('통나무', { exact: true })).toHaveCSS('text-decoration-line', 'line-through')
    await expect(page.getByText('수집할 요청 1개 · 총 30개')).toBeVisible()
    await expectNoOverflow(page)
    await page.screenshot({ path: testInfo.outputPath('resource-board.png'), fullPage: true })

    await page.reload()
    await expect(category.locator('option').filter({ hasText: /^버섯$/ })).toHaveCount(1)
    await expect(ownRow.getByRole('checkbox', { name: '통나무 완료' })).toBeChecked()
    await ownRow.getByRole('checkbox', { name: '통나무 완료' }).uncheck()
    await expect(otherRow.getByRole('checkbox', { name: '통나무 완료' })).not.toBeChecked()
    await otherRow.getByRole('button', { name: '취소', exact: true }).click()
    await expect(otherRow).toHaveCount(0)
    await expect(ownRow).toHaveCount(0)
    await expect(page.getByText('수집할 요청 1개 · 총 30개')).toBeVisible()
    await expect(page.getByText('취소됨', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '되돌리기' })).toHaveCount(0)
    await navigate(page, '내 정보')
    await navigate(page, '로그아웃')
    await navigate(page, '데모로 시작')
    await expect(mushroom).toBeVisible()
    await expect(ownRow).toHaveCount(0)
  } finally {
    await teammate.close()
  }
})

test('only the admin page offers profile deletion and keeps the roster count in sync', async ({ page }) => {
  await startDemo(page, '테스트 부족원')
  await navigate(page, '부족원 현황')
  await expect(page.getByText('전체 5명 · 5명 표시')).toBeVisible()
  await page.getByLabel('닉네임 검색').fill('나무')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /프로필 (관리|삭제)/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '나무결 전체 스킬 보기' })).toBeVisible()
  await navigate(page, '관리자')
  await expect(page.getByRole('heading', { name: '부족원 관리' })).toBeVisible()
  const manage = page.getByRole('button', { name: '나무결 프로필 삭제' })
  await manage.click()
  const confirmation = page.getByRole('dialog', { name: '나무결님의 프로필을 삭제할까요?' })
  await expect(confirmation.getByRole('button', { name: '취소' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirmation).toHaveCount(0)
  await expect(manage).toBeFocused()
  await manage.click()
  await confirmation.getByRole('button', { name: '프로필 삭제' }).click()
  await expect(page.getByText('나무결님의 프로필을 삭제했습니다.')).toBeVisible()
  await expect(page.getByText('전체 4명 · 0명 표시')).toBeVisible()
  await page.getByLabel('닉네임 검색').clear()
  await navigate(page, '현황 새로고침')
  await expect(page.getByRole('heading', { name: '솔잎' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '나무결' })).toHaveCount(0)
  await navigate(page, '부족원 현황')
  await expect(page.getByText('전체 4명 · 4명 표시')).toBeVisible()
  await expect(page.getByRole('button', { name: /프로필 (관리|삭제)/ })).toHaveCount(0)
  await expectNoOverflow(page)
})

test('the dashboard follows primary specialty and nickname changes while the weapon saves independently', async ({ page }, testInfo) => {
  await startDemo(page, '우나')
  const roster = page.getByRole('region', { name: '스킬별 주스킬 담당자' })
  const card = (name: string, screen = page) => screen.getByRole('region', { name: '스킬별 주스킬 담당자' })
    .locator('.specialist-card').filter({ has: screen.getByText(name, { exact: true }) })
  await expect(roster.getByRole('term')).toHaveText(skillOrder)
  await expect(page.getByRole('heading', { name: '개척 현황' })).toHaveCount(0)
  await expect(card('채집').getByRole('listitem')).toHaveText(['솔잎'])
  await expect(card('요리').getByRole('listitem')).toHaveText(['나무결'])
  await expect(card('생존')).toContainText('담당자 없음')

  const viewer = await page.context().newPage()
  const sharedSkill = (name: string) => card(name, viewer)
  try {
    await viewer.goto('/')
    await expect(sharedSkill('요리').getByRole('listitem')).toHaveText(['나무결'])
    await navigate(page, '내 스킬')
    const weapon = page.getByRole('combobox', { name: '주무기' })
    await expect(weapon).toHaveValue('')
    await expect(weapon.locator('option')).toHaveText(['미설정', '한손검', '한손도끼', '한손둔기', '양손검', '양손도끼', '양손둔기', '창', '활', '석궁'])
    await weapon.selectOption({ label: '창' })
    await expect(page.getByText('저장 완료', { exact: true })).toBeVisible()
    await page.locator('.primary-weapon-panel').screenshot({ path: testInfo.outputPath('primary-weapon.png') })
    await page.getByText('전문 분야 설정', { exact: true }).click()
    const main = page.getByRole('combobox', { name: '주스킬', exact: true })
    await main.selectOption('cooking')
    await page.getByRole('combobox', { name: '부스킬 1', exact: true }).selectOption('archery')
    await navigate(page, '전문 분야 적용')
    await expect(sharedSkill('요리').getByRole('listitem')).toHaveText(['나무결', '우나'])
    await expect(sharedSkill('궁술')).toContainText('담당자 없음')

    await navigate(page, '내 정보')
    await page.getByLabel('게임 닉네임').fill('새 우나')
    await navigate(page, '닉네임 저장')
    await expect(sharedSkill('요리').getByRole('listitem')).toHaveText(['나무결', '새 우나'])
    await page.reload()
    await expect(card('요리').getByRole('listitem')).toHaveText(['나무결', '새 우나'])
    await expectNoOverflow(page)
    await roster.screenshot({ path: testInfo.outputPath('specialist-roster.png') })

    await navigate(page, '내 스킬')
    await expect(weapon).toHaveValue('spear')
    await page.getByText('전문 분야 설정', { exact: true }).click()
    await main.selectOption('archery')
    await page.getByRole('combobox', { name: '부스킬 1', exact: true }).selectOption('cooking')
    await navigate(page, '전문 분야 적용')
    await expect(sharedSkill('요리').getByRole('listitem')).toHaveText(['나무결'])
    await expect(sharedSkill('궁술').getByRole('listitem')).toHaveText(['새 우나'])
    await weapon.selectOption({ label: '미설정' })
    await expect(page.getByText('저장 완료', { exact: true })).toBeVisible()
    await page.reload()
    await navigate(page, '내 스킬')
    await expect(weapon).toHaveValue('')
  } finally {
    await viewer.close()
  }
})

test('failed saves preserve skill changes and the edit can be retried', async ({ page }) => {
  await startDemo(page, '성장 중')
  await navigate(page, '내 스킬')
  await page.evaluate(() => {
    document.documentElement.dataset.failDemoWrites = 'true'
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'durango-career-demo:profiles:v1' && document.documentElement.dataset.failDemoWrites) {
        throw new Error('test failure')
      }
      write.call(this, key, value)
    }
  })
  await navigate(page, '채집 5레벨 올리기')
  await expect(page.getByRole('alert')).toContainText('저장 실패')
  await navigate(page, '채집 5레벨 올리기')
  await page.evaluate(() => { delete document.documentElement.dataset.failDemoWrites })
  await navigate(page, '다시 저장')
  await expect(page.getByText('저장 완료', { exact: true })).toBeVisible()
  await page.reload()
  await navigate(page, '내 스킬')
  await expect(page.getByRole('button', { name: '채집 레벨 편집' })).toHaveAccessibleDescription(/^10레벨/)
})

test('a legacy member edits skills using card controls and restores levels and specialties', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const profiles = 'durango-career-demo:profiles:v1'
    if (localStorage.getItem(profiles) !== null) return
    localStorage.setItem(profiles, JSON.stringify({
      'demo-player': {
        nickname: '기존 부족원',
        selectedCareerIds: ['sample-craft'],
        progressByCareer: { 'sample-craft': { 'set-goal': true } },
      },
    }))
    localStorage.setItem('durango-career-demo:session', 'demo-player')
  })
  await page.goto('/')
  await navigate(page, '내 스킬')
  const cooking = page.getByRole('article', { name: '요리' })
  const cookButton = cooking.getByRole('button', { name: '요리 레벨 편집' })
  const increase = cooking.getByRole('button', { name: '요리 5레벨 올리기' })
  const decrease = cooking.getByRole('button', { name: '요리 5레벨 내리기' })
  const summary = page.getByRole('definition')
  await expect(page.getByRole('article')).toHaveCount(12)
  expect(await page.getByRole('article').evaluateAll((cards) => cards.map((card) => card.getAttribute('aria-label')))).toEqual(skillOrder)
  expect(await page.locator('.skill-grid').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length))
    .toBe(testInfo.project.name === 'desktop' ? 4 : 2)
  const paths = await page.locator('.skill-grid .skill-icon path').evaluateAll((icons) => icons.map((icon) => icon.getAttribute('d')))
  expect(paths.every(Boolean) && new Set(paths).size).toBe(12)
  await expect(summary).toHaveText(['0/ 12', '0', '0%', '미설정', '미설정'])
  await expect(decrease).toBeDisabled()
  await increase.click()
  await increase.click()
  await expect(cookButton).toHaveAccessibleDescription(/^10레벨/)
  await decrease.click()
  await expect(cookButton).toHaveAccessibleDescription(/^5레벨/)
  await expect(cooking.locator('.skill-tile-meter').getByRole('progressbar')).toHaveAttribute('value', '5')

  await cookButton.focus()
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: '요리 레벨 편집' })
  const cookLevel = editor.getByRole('combobox', { name: '요리 레벨 선택' })
  await expect(cookLevel.getByRole('option')).toHaveCount(13)
  await cookLevel.selectOption('55')
  await page.keyboard.press('Escape')
  await expect(cookButton).toBeFocused()
  await increase.click()
  await expect(increase).toBeDisabled()
  await expect(cooking.getByText('MAX', { exact: true })).toBeVisible()
  await navigate(page, '방어 레벨 편집')
  const defense = page.getByRole('dialog', { name: '방어 레벨 편집' })
  await defense.getByLabel('방어 레벨 선택').selectOption('30')
  await defense.getByRole('button', { name: '완료' }).click()
  await expect(summary).toHaveText(['1/ 12', '7.5', '12.5%', '미설정', '미설정'])

  await page.getByText('전문 분야 설정', { exact: true }).click()
  const main = page.getByRole('combobox', { name: '주스킬', exact: true })
  const secondary = page.getByRole('combobox', { name: '부스킬 1', exact: true })
  await expect(main.locator('option')).toHaveText(['선택해 주세요', ...skillOrder])
  await main.selectOption('archery')
  await expect(page.locator('.specialty-field-label .skill-icon[data-skill="archery"]')).toBeVisible()
  await navigate(page, '전문 분야 적용')
  await expect(page.getByRole('alert')).toHaveText('부스킬을 1~2개 선택해 주세요.')
  await expect(secondary.locator('option[value="archery"]')).toHaveCount(0)
  await secondary.selectOption('cooking')
  await navigate(page, '전문 분야 적용')
  await expect(cookButton).toHaveAccessibleDescription('60레벨, 성장률 100%, 만렙, 부스킬')
  await expect(cooking.locator('.skill-icon[data-role="secondary"][data-max="true"]')).toHaveCSS('color', 'rgb(226, 200, 135)')
  await expect(cooking.locator('.secondary-badge')).toHaveCSS('color', 'rgb(168, 200, 207)')
  await expect(page.getByText('저장 완료', { exact: true })).toBeVisible()
  await expectNoOverflow(page)
  await cooking.screenshot({ path: testInfo.outputPath('skill-controls.png') })
  await page.screenshot({ path: testInfo.outputPath('skill-grid.png'), fullPage: true })

  await page.reload()
  await navigate(page, '내 스킬')
  await expect(cookButton).toHaveAccessibleDescription('60레벨, 성장률 100%, 만렙, 부스킬')
  await expect(summary).toHaveText(['1/ 12', '7.5', '12.5%', '궁술', '요리'])
  await navigate(page, '부족원 현황')
  const own = page.getByRole('group', { name: '기존 부족원 스킬 레벨' })
  await expect(own.getByRole('img', { name: '요리 60레벨, 부스킬' })).toBeVisible()
  await expect(own.locator('[data-skill="cooking"] path')).toHaveAttribute('d', paths[7]!)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('durango-career-demo:profiles:v1')!)['demo-player'].selectedCareerIds))
    .toEqual(['sample-craft'])
})

test('member list shows every skill at a glance and retains filters when browsing the statistics', async ({ page }, testInfo) => {
  await startDemo(page, '테스트 부족원')
  await navigate(page, '부족원 현황')
  const strip = page.getByRole('group', { name: '여울 스킬 레벨' })
  await expect(strip.getByRole('img')).toHaveCount(12)
  expect(await strip.getByRole('img').evaluateAll((items) => items.map((item) => item.getAttribute('aria-label')?.split(/ \d+레벨/)[0])))
    .toEqual(skillOrder)
  await expect(strip.getByRole('img', { name: '무기/도구 제작 40레벨, 주스킬' })).toBeVisible()
  const columnCount = (grid: Element) => getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const desktop = testInfo.project.name === 'desktop'
  expect(await page.locator('.member-list').evaluate(columnCount)).toBe(desktop ? 2 : 1)
  expect(await strip.evaluate(columnCount)).toBe(desktop ? 12 : 6)
  await expectNoOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('members.png'), fullPage: true })

  await page.getByText('스킬 필터', { exact: true }).click()
  await expect(page.getByLabel('스킬 종류').locator('option')).toHaveText(['전체 스킬', ...skillOrder])
  await page.getByLabel('스킬 종류').selectOption('cooking')
  await page.getByLabel('최소 스킬 레벨').selectOption('60')
  await page.getByLabel('만렙 여부').selectOption('max')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(strip.getByRole('img', { name: '요리 60레벨, 부스킬' })).toHaveAttribute('data-highlighted', 'true')
  await page.getByLabel('닉네임 검색').fill('여울')
  await page.getByLabel('만렙 여부').selectOption('below-max')
  await expect(page.getByText('검색 조건에 맞는 부족원이 없습니다.')).toBeVisible()
  await page.getByLabel('만렙 여부').selectOption('max')

  const detailButton = page.getByRole('button', { name: '여울 전체 스킬 보기' })
  await detailButton.click()
  const detail = page.getByRole('dialog', { name: '여울' })
  await expect(detail.locator('.member-levels').getByRole('term')).toHaveText(skillOrder)
  await page.screenshot({ path: testInfo.outputPath('member-detail.png'), fullPage: true })
  await expect(detail.getByRole('heading', { name: '선택한 진로' })).toHaveCount(0)
  await detail.getByRole('button', { name: '닫기' }).click()
  await expect(detailButton).toBeFocused()
  await navigate(page, '부족 통계')
  const stats = page.getByRole('table', { name: '스킬별 부족원 집계' })
  await expect(stats.getByRole('rowheader')).toHaveText(skillOrder)
  await expect(stats.getByRole('row', { name: /^요리 / }).locator('th, td')).toHaveText(['요리', '1명', '1명', '1명'])
  await expectNoOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('skill-stats.png'), fullPage: true })
  await navigate(page, '부족원 현황')
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('renders the sign-in screen with local fonts', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('DURANGO : PRIMORIA')
  await expect(page.getByRole('heading', { name: '부족 기록에 접속' })).toBeVisible()
  const fonts = await page.evaluate(async () => {
    const pretendard = await document.fonts.load('600 16px Pretendard', '부족')
    const oswald = await document.fonts.load('500 16px Oswald', 'PRIMORIA')
    return [pretendard[0]?.status, oswald[0]?.status]
  })
  expect(fonts).toEqual(['loaded', 'loaded'])
  await expectNoOverflow(page)
})
