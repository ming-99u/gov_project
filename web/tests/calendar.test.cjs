// lib/calendar.ts — 마감일 캘린더 저장 (구글 캘린더 주소·.ics 내용)
// node tests/calendar.test.cjs
//
// 2026-12-04: 상세 페이지는 revalidate=false 로 배포 때 그린 HTML 을 쓴다. 저장 버튼 하나 때문에
// 서버 라우트를 두면 그 정적 캐시가 깨지므로, 문자열 조립만 하는 순수 함수로 두고 여기서 검사한다.
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const cal = lib("calendar");

const ev = cal.calendarEvent({
  title: "서대문구 임신축하금 지원",
  end: "2026-12-20",
  url: "https://gov.mmiinngg.com/post/seodaemun-1234",
  summary: "임신·출산 가정에 30만 원, 첫돌 가정에는 20만 원을 지급해요.",
  agency: "정부24",
});

assert.ok(ev, "마감일이 있으면 일정을 만들어야 한다");
assert.equal(ev.date, "2026-12-20");
assert.equal(ev.endDate, "2026-12-21", "ICS 종일 일정의 끝일은 다음 날이어야 한다");
assert.ok(ev.title.startsWith("[마감]"), "제목에 마감 표시가 있어야 한다");
assert.ok(ev.details.includes("https://gov.mmiinngg.com/post/seodaemun-1234"), "공고 주소가 설명에 들어가야 한다");

// 날짜가 없거나 이상하면 버튼을 그리지 않는다 (상시·이미 마감·오타)
assert.equal(cal.calendarEvent({ title: "상시 사업", end: null, url: "u" }), null);
assert.equal(cal.calendarEvent({ title: "이상한 날짜", end: "2026-13-01", url: "u" }), null);
assert.equal(cal.calendarEvent({ title: "월만", end: "2026-12", url: "u" }), null);

// 구글 캘린더 주소
const g = new URL(cal.googleCalendarUrl(ev));
assert.equal(g.origin + g.pathname, "https://calendar.google.com/calendar/render");
assert.equal(g.searchParams.get("action"), "TEMPLATE");
assert.equal(g.searchParams.get("dates"), "20261220/20261221", "올데이 일정은 YYYYMMDD/YYYYMMDD");
assert.equal(g.searchParams.get("text"), ev.title);
assert.ok(g.searchParams.get("details").includes("/post/seodaemun-1234"));
assert.equal(g.searchParams.get("ctz"), "Asia/Seoul");

// .ics — 종일 일정, 3일 전·1일 전 알림, 공고 주소
const ics = cal.icsContent(ev, new Date("2026-12-04T00:00:00Z"));
assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"), "CRLF 로 시작해야 한다");
assert.ok(ics.trimEnd().endsWith("END:VCALENDAR"));
assert.ok(ics.includes("DTSTART;VALUE=DATE:20261220"));
assert.ok(ics.includes("DTEND;VALUE=DATE:20261221"));
assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2, "알림은 3일 전·1일 전 두 번");
assert.ok(ics.includes("TRIGGER:-P3D"));
assert.ok(ics.includes("TRIGGER:-P1D"));
assert.ok(ics.includes("DTSTAMP:20261204T000000Z"));
assert.ok(ics.includes(ev.url), "URL 줄에 공고 주소가 있어야 한다");
// 같은 공고·같은 날짜면 UID 가 같다 (다시 받아도 일정이 겹치지 않게)
assert.equal(cal.icsContent(ev, new Date("2026-12-05T00:00:00Z")).match(/UID:(.*)/)[1], ics.match(/UID:(.*)/)[1]);

// 쉼표·세미콜론은 ICS 규칙대로 escape 한다 (설명에 쉼표가 들어간다)
assert.ok(ics.includes("\\,"), "설명의 쉼표는 escape 되어야 한다");

// 75옥텟 넘는 줄은 접는다 — 한글은 3옥텟이라 글자 중간에서 자르면 깨진다
const long = cal.foldIcsLine(`SUMMARY:${"가".repeat(60)}`);
const parts = long.split("\r\n ");
assert.ok(parts.length > 1, "긴 줄은 여러 줄로 접혀야 한다");
for (const p of parts) assert.ok(Buffer.byteLength(p, "utf8") <= 75, `줄이 75옥텟을 넘었다: ${Buffer.byteLength(p, "utf8")}`);
assert.equal(parts.join("").includes("\uFFFD"), false, "깨진 글자가 있으면 안 된다");
assert.equal(parts.join(""), `SUMMARY:${"가".repeat(60)}`);

// 파일 이름 — 경로 구분자·따옴표 같은 글자는 뺀다
assert.equal(cal.icsFileName('서대문구 "임신/축하금"'), "서대문구-임신축하금-마감일.ics");
assert.ok(cal.icsFileName("").endsWith("-마감일.ics"));

console.log("calendar checks passed");
