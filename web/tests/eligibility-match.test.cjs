// 공개 사업의 자격 요건(programs.elig_*)이 맞춤 혜택을 세 갈래로 가르는지 — DB 에 백필한 값 그대로 넣고 돌린다.
// 요건이 비어 있던 동안 /me 는 전부 "확인 필요"였다. 그 회귀를 잡는 검사.
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

function load(name, shim = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', name + '.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', code)(mod.exports, (id) => shim[id] ?? require(id), mod);
  return mod.exports;
}
const regions = load('regions');
const age = load('age');
const medianIncome = load('median-income');
const sigungu = load('sigungu', { './regions': regions });
const e = load('eligibility', { './regions': regions, './age': age, './sigungu': sigungu, './median-income': medianIncome });
const E = (o) => ({ ...e.EMPTY_ELIGIBILITY, ...o });

const 제주이사비 = [E({ incomeMaxRatio: 180, ageMin: 19, ageMax: 39, regions: ['제주'], requires: ['noHome'], excludes: ['foreigner'], confidence: 'high' }), '제주도'];
const 충주입학금 = [E({ regions: ['충북'], requires: ['multiChild'], confidence: 'medium' }), '충북'];
const 사회통합 = [E({ requires: ['foreigner'], confidence: 'high' }), '전국'];

const v = (prof, [elig, region]) => e.matchEligibility({ ...e.EMPTY_PROFILE, ...prof }, elig, { region }).verdict;

// 만 N세가 되는 생년월일 — 1월 1일이면 올해 생일이 지난 셈이라 만 나이·연 나이가 둘 다 N
const 나이 = (n) => `${new Date().getFullYear() - n}-01-01`;
const 제주청년 = { householdSize: 1, birthDate: 나이(30), monthlyIncome: 2_500_000, region: '제주', conditions: ['noHome'] };
assert.equal(v(제주청년, 제주이사비), 'likely');
assert.equal(v(제주청년, 충주입학금), 'unlikely', '다른 시도 사업은 걸러져야 한다');
assert.equal(v(제주청년, 사회통합), 'unlikely', '외국인 전용 사업이 내국인에게 올라오면 안 된다');

// 소득이 넘으면 미해당 (1인 가구 기준 중위소득 100% ≈ 256만 원 → 600만 원은 234%)
assert.equal(v({ ...제주청년, monthlyIncome: 6_000_000 }, 제주이사비), 'unlikely');
// 나이가 넘으면 미해당
assert.equal(v({ ...제주청년, birthDate: 나이(45) }, 제주이사비), 'unlikely');

// 요건이 비어 있는 사업(아직 추출 못 한 건)은 배제하지 않고 '확인 필요'로 남긴다
assert.equal(v(제주청년, [e.EMPTY_ELIGIBILITY, '전국']), 'maybe');

// 소득·나이를 입력하지 않았으면 다른 근거가 있어도 '조건 충족'이 아니라 '확인 필요' (11-12 모바일 점검)
const m = e.matchEligibility(
  { ...e.EMPTY_PROFILE, region: '제주', conditions: ['noHome'] },
  제주이사비[0],
  { region: 제주이사비[1] },
);
assert.equal(m.verdict, 'maybe');
assert.equal(v({ ...제주청년, birthDate: null }, 제주이사비), 'maybe', '나이만 비어도 확인 필요');
assert.deepEqual(m.unknown, ['소득 기준', '연령 기준']);

// 지역 미입력 — '거주 지역'을 두 번 세지 않는다
const d = e.matchEligibility({ ...e.EMPTY_PROFILE, conditions: ['multiChild'] }, 충주입학금[0], { region: 충주입학금[1] });
assert.deepEqual(d.unknown, ['거주 지역']);

// ── 시군구(P0-B) — 서울에 살아도 강서구 사업은 마포구 주민에게 해당되지 않는다 ──
const 강서보험 = E({ regions: ['서울'], confidence: 'high' });
const 서울마포 = { ...제주청년, region: '서울', district: '마포구' };
const 강서 = e.matchEligibility(서울마포, 강서보험, { region: '서울', district: '강서구' });
assert.equal(강서.verdict, 'unlikely', '다른 시군구 사업은 걸러져야 한다');
assert.equal(강서.districtFit, 'other');
assert.ok(강서.failed.some((f) => f.includes('강서구')), '제외 이유에 시군구 이름이 있어야 한다');

// 같은 구·시도 전체 사업은 그대로 통과
assert.notEqual(e.matchEligibility({ ...서울마포, district: '강서구' }, 강서보험, { region: '서울', district: '강서구' }).verdict, 'unlikely');
assert.notEqual(e.matchEligibility(서울마포, 강서보험, { region: '서울', district: '' }).verdict, 'unlikely');

// 내 시군구를 안 넣었으면 '조건 충족'이라 말하지 않는다 (확인 필요 + 거주 시군구 미입력)
const noDistrict = e.matchEligibility({ ...서울마포, district: null }, 강서보험, { region: '서울', district: '강서구' });
assert.equal(noDistrict.verdict, 'maybe');
assert.ok(noDistrict.unknown.includes('거주 시군구'));
assert.equal(noDistrict.checkKind, 'need_input');

// ── 공고문 확인 요건(P0-A) — 구조화하지 못한 요건이 있으면 verdict 상한은 maybe ──
const 탈모 = E({
  incomeMaxRatio: 180,
  ageMin: 19,
  ageMax: 39,
  regions: ['서울'],
  requires: ['noHome'],
  needsCheck: ['탈모증 진단을 받은 사람'],
  confidence: 'high',
});
const 탈모결과 = e.matchEligibility({ ...서울마포, district: '성동구' }, 탈모, { region: '서울', district: '성동구' });
assert.equal(탈모결과.verdict, 'maybe', '공고문에만 적힌 요건이 있으면 조건 충족이라고 말하지 않는다');
assert.equal(탈모결과.checkKind, 'needs_check');
assert.deepEqual(탈모결과.needsCheck, ['탈모증 진단을 받은 사람']);

// ── 2026-12-29: '수급자 또는 차상위' 택1(OR) — requires 에 basicRecipient 와 nearPoor 가 함께 있으면 한쪽만 해당해도 통과 ──
// 실제 사례: 광양시 관광취약계층 행복여행활동 지원 (지원대상 "기초생활수급자 또는 차상위계층이에요")
const 수급자또는차상위 = E({ requires: ['basicRecipient', 'nearPoor'], confidence: 'high' });
const 광양결과 = (conditions) =>
  e.matchEligibility(
    { ...e.EMPTY_PROFILE, householdSize: 1, birthDate: 나이(36), monthlyIncome: 500000, region: '전남', district: '광양시', conditions },
    수급자또는차상위,
    { region: '전남', district: '광양시' },
  );
const 수급자만 = 광양결과(['basicRecipient']);
const 차상위만 = 광양결과(['nearPoor']);
const 둘다 = 광양결과(['basicRecipient', 'nearPoor']);
const 해당없음 = 광양결과([]);
for (const [label, r] of [['수급자만', 수급자만], ['차상위만', 차상위만], ['둘 다', 둘다]]) {
  assert.equal(r.verdict, 'likely', `${label}: 택1 조건은 한쪽만 해당해도 통과해야 한다`);
  assert.ok(r.passed.includes('기초생활수급자·차상위계층'), `${label}: 통과 설명은 OR 그룹 한 줄`);
  assert.equal(r.failed.length, 0, `${label}: 미해당 사유가 없어야 한다`);
}
assert.equal(해당없음.verdict, 'unlikely', '둘 다 아니면 미해당');
assert.deepEqual(해당없음.failed, ['기초생활수급자·차상위계층 해당자 대상']);
// 다른 필수 조건과 함께 있어도 OR 그룹은 따로 판정된다
const 수급자만_장애아님 = e.matchEligibility(
  { ...e.EMPTY_PROFILE, birthDate: 나이(36), region: '전남', district: '광양시', conditions: ['basicRecipient'] },
  E({ requires: ['disabled', 'basicRecipient', 'nearPoor'], confidence: 'high' }),
  { region: '전남', district: '광양시' },
);
assert.equal(수급자만_장애아님.verdict, 'unlikely');
assert.deepEqual(수급자만_장애아님.failed, ['장애 해당자 대상'], 'OR 그룹이 아닌 다른 requires 는 그대로 AND 로 걸러야 한다');

// 요건을 하나도 못 읽은 사업은 '자료 없음', 입력이 비어 못 본 사업은 '내 정보 필요'
assert.equal(e.matchEligibility(제주청년, e.EMPTY_ELIGIBILITY, { region: '전국' }).checkKind, 'no_data');
const 소득만 = E({ incomeMaxRatio: 100, confidence: 'high' });
assert.equal(
  e.matchEligibility({ ...e.EMPTY_PROFILE, birthDate: 나이(30), region: '제주', conditions: ['noHome'] }, 소득만, { region: '전국' }).checkKind,
  'need_input',
);

console.log('Eligibility match checks passed');
