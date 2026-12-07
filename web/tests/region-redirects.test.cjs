// 옛 전체 시·도명 지역 주소(/region/제주도 · /region/서울특별시)가 301 로 약칭 주소로 옮겨지는지 검사한다.
// 2026-12-07: /region/제주도·/region/서울특별시 가 404 였다 — 정식 주소는 /region/제주 같은 약칭이다.
const assert = require('node:assert/strict');
const { lib } = require('./_load-ts.cjs');
const nextConfig = require('../next.config.js');

const { SIDO_LIST, SIDO_ALIASES } = lib('regions');

(async () => {
  const redirects = await nextConfig.redirects();
  const bySource = new Map(redirects.map((r) => [r.source, r]));
  const enc = encodeURIComponent;

  // 1) DB·URL 에서 쓰는 모든 시도 표기(약칭 빼고)가 리다이렉트를 가져야 한다
  //    source 는 인코딩한 모양으로 적는다 — Next 는 요청의 인코딩된 경로와 맞춘다
  for (const [key, aliases] of Object.entries(SIDO_ALIASES)) {
    assert.ok(SIDO_LIST.includes(key), `약칭 ${key} 는 SIDO_LIST 에 있어야 한다`);
    for (const alias of aliases) {
      if (alias === key) continue;
      const rule = bySource.get(`/region/${enc(alias)}`);
      assert.ok(rule, `/region/${alias} 리다이렉트가 없다`);
      assert.equal(rule.destination, `/region/${enc(key)}`, `/region/${alias} 는 /region/${key} 로 가야 한다`);
      assert.equal(rule.statusCode, 301, `/region/${alias} 는 301 영구 이동이어야 한다`);
      assert.ok(!rule.permanent, 'statusCode 와 permanent 를 함께 쓰지 않는다 (Next 규칙)');
    }
  }

  // 2) 대표 주소 몇 개 — 보고서에 쓰는 값
  assert.equal(bySource.get(`/region/${enc('제주도')}`).destination, `/region/${enc('제주')}`);
  assert.equal(bySource.get(`/region/${enc('제주특별자치도')}`).destination, `/region/${enc('제주')}`);
  assert.equal(bySource.get(`/region/${enc('서울특별시')}`).destination, `/region/${enc('서울')}`);
  assert.equal(bySource.get(`/region/${enc('부산광역시')}`).destination, `/region/${enc('부산')}`);
  assert.equal(bySource.get(`/region/${enc('강원특별자치도')}`).destination, `/region/${enc('강원')}`);
  assert.equal(bySource.get(`/region/${enc('전북특별자치도')}`).destination, `/region/${enc('전북')}`);

  // 3) 같은 source 가 두 번 나오면 Next 가 빌드에서 죽는다
  assert.equal(bySource.size, redirects.length, '같은 source 의 리다이렉트가 중복됐다');

  // 4) 기존 /og 리다이렉트는 그대로
  assert.equal(bySource.get('/og').destination, '/og-default.png');

  console.log('Region alias redirect checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
