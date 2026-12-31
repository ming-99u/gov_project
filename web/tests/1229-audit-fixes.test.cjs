// 복지모아 2026-12-29 점검 반영 — 소스 수준 회귀 검사
//   · llms.txt '최근 올라온 지원사업' 섹션 (마감임박 20건이 차도 최신 글이 실린다 — 2026-12-30 상한 20건 → 12-31 40건)
//   · extra.forms 0건 + 구비서류 있음 → 서식·기관 문의 안내 한 줄
//   · Analytics.tsx config(send_page_view:false) 를 w.gtag 가드 밖에서 1회 호출
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const web = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(web, p), 'utf8');

// 1) llms.txt — 마감임박 목록과 별도로 최근 올라온 지원사업 섹션
const llmsRoute = read('app/llms.txt/route.ts');
assert.match(llmsRoute, /import \{[^}]*recentPrograms[^}]*\} from "@\/lib\/llms-programs"/, 'recentPrograms 를 불러온다');
assert.match(llmsRoute, /const recentSample = recentPrograms\(programs, shownSlugs, 40\)/, '최신 글 40건 추출(2026-12-31 상한 확대)');
assert.match(llmsRoute, /## 최근 올라온 지원사업/, '최근 글 섹션 제목');
assert.match(llmsRoute, /recentSample\.map\(\(p\) => programLine\(p, SITE_URL\)\)/, '최근 글도 programLine 형식');
assert.match(llmsRoute, /7일 안에 마감하는 글\(최대 20건\)과 최근 올라온·갱신된 글\(최대 40건/, '안내 문구가 실제 상한과 일치(글 수가 적어도 어긋나지 않게)');

// 2) 서식 0건 + 구비서류 안내 — RelatedForms 의 hasDocs 분기와 상세 페이지 배선
const forms = read('components/RelatedForms.tsx');
assert.match(forms, /hasDocs\?: boolean/, 'hasDocs prop');
assert.match(forms, /if \(!forms\.length\) \{/, '빈 forms 분기');
assert.match(forms, /if \(!hasDocs\) return null;/, '서류도 없으면 숨김');
assert.match(forms, /서식은 담당 기관에 문의하거나 원문 공고문에서 확인하세요\./, '안내 한 줄 문구');

const postPage = read('app/post/[slug]/page.tsx');
assert.doesNotMatch(postPage, /post\.해설\?\.forms &&/, 'forms 가 없어도 해설이 있으면 서식 안내를 그린다');
assert.match(postPage, /hasDocs=\{detail\.docs\.length > 0 \|\| \(post\.해설\.documents\?\.length \?\? 0\) > 0\}/, '구비서류 판정으로 hasDocs 전달');
assert.match(postPage, /<RelatedForms forms=\{\[\]\} slug=\{post\.슬러그\} variant="inline" hasDocs \/>/, '해설 없는 글도 서류가 있으면 안내');

// 3) Analytics — config(send_page_view:false) 가 if (!w.gtag) 밖에서 gaId 당 한 번 호출
const analytics = read('components/Analytics.tsx');
const ifBlockEnd = analytics.indexOf('w.gtag("js", new Date());');
assert.ok(ifBlockEnd > 0, 'gtag 설치 스텁/초기화가 있어야 한다');
const configIdx = analytics.indexOf('"config", gaId, { send_page_view: false }');
assert.ok(configIdx > ifBlockEnd, 'config 호출은 if (!w.gtag) 블록 밖(뒤)에 있어야 한다');
assert.match(analytics, /let configuredId: string \| null = null;/, 'gaId 당 한 번만 설정하는 상태');
assert.match(analytics, /if \(configuredId !== gaId\) \{\s*configuredId = gaId;/, 'configuredId 가드');

console.log('1229 audit fixes: ok');
