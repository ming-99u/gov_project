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
const e = load('eligibility', { './regions': regions, './age': age });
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

console.log('Eligibility match checks passed');
