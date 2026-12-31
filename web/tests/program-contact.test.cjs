// 문의처 — 지점이 여러 곳이면 한 곳만 보이고 나머지는 접힌다 (2026-12-05)
// (node tests/program-contact.test.cjs)
//
// 지키려는 것
//  1) 정부24 '전화문의' 원문("부서/번호||부서/번호")이 지점별 목록으로 갈라진다 — 이름과 번호를 섞지 않는다
//  2) 지점 20곳이어도 먼저 보이는 것은 한 곳뿐이고, 나머지는 접힌 목록으로 넘어간다 (모바일 문의 칸이 화면을 다 먹던 문제)
//  3) 대표·콜센터 번호가 뒤에 있으면 그것을 앞으로 올린다
//  4) 원문 오타(하이픈 두 번 "032--564-0252")는 표시할 때 고친다
//  5) 한두 곳뿐이면 접지 않는다 — 예전처럼 한 줄
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

function load(rel) {
  const cache = new Map();
  const resolveTs = (file) => {
    const abs = path.resolve(file);
    for (const c of [abs, `${abs}.ts`, path.join(abs, 'index.ts')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    throw new Error(`없는 파일: ${file}`);
  };
  const loadTs = (file) => {
    const target = resolveTs(file);
    if (cache.has(target)) return cache.get(target);
    const code = ts.transpileModule(fs.readFileSync(target, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const mod = { exports: {} };
    cache.set(target, mod.exports);
    const localRequire = (id) =>
      id.startsWith('.') ? loadTs(path.resolve(path.dirname(target), id)) : require(id);
    new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
    cache.set(target, mod.exports);
    return mod.exports;
  };
  return loadTs(path.join(__dirname, rel));
}

const { contactItems, contactView, contactText, normalizePhone } = load('../lib/program-contact.ts');

const DODAM =
  '도담도담 장난감월드 예술회관역점/032-422-7833||도담도담 장난감월드 경인교대입구역점/032-552-7833||' +
  '도담도담 장난감월드 동구청점/032-772-0252||도담도담 장난감월드 검단점/032--564-0252';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('부서/번호 원문을 지점별로 가른다', () => {
  const items = contactItems('기획요금과/042-715-6083||동부사업소/042-715-6661');
  assert.deepEqual(items, [
    { name: '기획요금과', phone: '042-715-6083' },
    { name: '동부사업소', phone: '042-715-6661' },
  ]);
  // 번호가 없는 "주민센터/-" 는 이름만
  assert.deepEqual(contactItems('주민센터/-'), [{ name: '주민센터' }]);
  // 예전 한 줄 표기는 그대로 유지된다 (다른 화면·문서가 이 함수를 쓴다)
  assert.equal(contactText('기획요금과/042-715-6083||동부사업소/042-715-6661'), '기획요금과 042-715-6083, 동부사업소 042-715-6661');
});

test('지점 20곳이면 한 곳만 앞에 서고 나머지는 접힌다', () => {
  const items = contactItems(DODAM);
  assert.equal(items.length, 4);
  const view = contactView(DODAM);
  assert.equal(view.total, 4);
  assert.equal(view.lead.name, '도담도담 장난감월드 예술회관역점');
  assert.equal(view.lead.phone, '032-422-7833');
  assert.equal(view.rest.length, 3);
  assert.equal(view.representative, false); // 지점명이 대표번호는 아니다
  assert.ok(!view.rest.some((c) => c.name === view.lead.name));
});

test('대표·콜센터 번호가 뒤에 있으면 앞으로 올린다', () => {
  const view = contactView('서울시청 복지과/02-2133-1111||복지로 콜센터/1600-1234');
  assert.equal(view.lead.name, '복지로 콜센터');
  assert.equal(view.representative, true);
  assert.deepEqual(view.rest.map((c) => c.name), ['서울시청 복지과']);
});

test('원문 오타 하이픈 두 번은 표시할 때 고친다', () => {
  const items = contactItems(DODAM);
  assert.equal(items[3].phone, '032-564-0252');
});

test('쉼표로 이어진 원문도 지점별로 가른다', () => {
  const items = contactItems('강남구청/02-2100-1111, 서초구청/02-2100-2222');
  assert.equal(items.length, 2);
  assert.equal(items[1].name, '서초구청');
});

test('한두 곳이면 접지 않는다', () => {
  const one = contactView('기획요금과/042-715-6083');
  assert.equal(one.rest.length, 0);
  const two = contactView('기획요금과/042-715-6083||동부사업소/042-715-6661');
  assert.equal(two.total, 2);
  assert.equal(two.rest.length, 1); // 화면은 total<=2 이면 한 줄로 보여 준다
  assert.deepEqual(contactView(''), { rest: [], total: 0, representative: false });
});

// 2026-12-10 점검 — 부산형 산후조리비 상세 '문의'가 "중구 보건소 0516004783대표" 한 덩어리로 나왔다.
// 하이픈 없는 번호는 지역번호·국번·가입자 번호로 끊고, 번호 뒤 '대표'는 라벨로 떼어 낸다.
test('하이픈 없이 붙은 번호도 지역번호로 끊어 보여 준다', () => {
  assert.equal(normalizePhone('0516004783'), '051-600-4783'); // 부산 3-3-4
  assert.equal(normalizePhone('05160047830'), '051-6004-7830'); // 11자리는 3-4-4
  assert.equal(normalizePhone('0212345678'), '02-1234-5678'); // 서울 2-4-4
  assert.equal(normalizePhone('021234567'), '02-123-4567'); // 서울 2-3-4
  assert.equal(normalizePhone('15881234'), '1588-1234'); // 대표번호 4-4
  assert.equal(normalizePhone('01012345678'), '010-1234-5678');
  assert.equal(normalizePhone('032--564-0252'), '032-564-0252'); // 이미 끊긴 번호는 그대로
});

test("번호에 붙은 '대표' 라벨은 번호가 아니라 역할 — 이름에서 떼고 대표로 표시한다", () => {
  const items = contactItems('중구 보건소/0516004783대표');
  assert.deepEqual(items, [{ name: '중구 보건소', phone: '051-600-4783', representative: true }]);
  // 지점 목록에서도 대표가 첫 자리에 서고 '대표' 글자가 이름에 남지 않는다
  const raw = '중구 보건소/0516004783대표||서구 보건소/0512404866||동구 보건소/0514406564';
  const view = contactView(raw);
  assert.equal(view.lead.name, '중구 보건소');
  assert.equal(view.lead.phone, '051-600-4783');
  assert.equal(view.representative, true);
  assert.ok(!view.lead.name.includes('대표'));
  assert.deepEqual(view.rest.map((c) => c.phone), ['051-240-4866', '051-440-6564']);
});

test("번호 범위(~5504)는 한 덩어리로 남기고 부서명에 섞지 않는다", () => {
  // 2026-12-11 점검 — 정읍시 상세·서식 페이지 문의가 "정읍시청 노인장애인과 ~5504 063-539-5503" 으로 뒤섞였다
  assert.deepEqual(contactItems("정읍시청 노인장애인과/063-539-5503~5504"), [
    { name: "정읍시청 노인장애인과", phone: "063-539-5503~5504" },
  ]);
  // 띄어 쓴 범위도 같다
  assert.deepEqual(contactItems("정읍시청 노인장애인과 063-539-5503 ~ 5504"), [
    { name: "정읍시청 노인장애인과", phone: "063-539-5503~5504" },
  ]);
  // 범위로 시작하는 다른 번호는 범위로 보지 않는다 — 다음 번호를 잘라 먹으면 안 된다
  assert.deepEqual(contactItems("본청/02-1234-5678||지소/02-1234-9999"), [
    { name: "본청", phone: "02-1234-5678" },
    { name: "지소", phone: "02-1234-9999" },
  ]);
});

// 2026-12-31 점검 — 같은 번호가 두 번 적힌 문의처("인천전세피해지원센터 032-440-1805, 032-440-1805")는 한 번만 남긴다.
// 부서명이 긴 값("동대문구 부동산정보과(전세피해지원센터)")도 이름과 번호를 온전히 가른다.
test('같은 번호가 두 번 오면 한 번만 남긴다', () => {
  assert.deepEqual(contactItems('인천전세피해지원센터 032-440-1805, 032-440-1805'), [
    { name: '인천전세피해지원센터', phone: '032-440-1805' },
  ]);
  // 이름 없는 번호가 먼저 와도 이름 있는 쪽을 남긴다
  assert.deepEqual(contactItems('032-440-1805, 인천전세피해지원센터 032-440-1805'), [
    { name: '인천전세피해지원센터', phone: '032-440-1805' },
  ]);
  // 부서명 반복을 합친 값은 둘째 줄 번호만 남고, 긴 부서명도 잘리지 않는다
  assert.deepEqual(contactItems('건강관리과 02-3423-7230, 02-3423-7261'), [
    { name: '건강관리과', phone: '02-3423-7230' },
    { name: '', phone: '02-3423-7261' },
  ]);
  assert.equal(
    contactItems('동대문구 부동산정보과(전세피해지원센터) 02-2127-4211, 02-2127-4418')[0].name,
    '동대문구 부동산정보과(전세피해지원센터)'
  );
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`not ok - ${name}`);
    console.error(e && e.message ? e.message : e);
  }
}
if (failed) process.exit(1);
