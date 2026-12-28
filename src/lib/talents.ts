// 달란트 (영아부 전용) 계산. 기획: docs/달란트-기획안.md
// - 출석 1코인: 출석 기록(studentMarks 의 "P")으로 계산한다. 따로 저장하지 않는다.
// - 2025년까지(예전 규칙): 말씀 암송 1코인(한 달 2번), 축복기도문 1코인(한 달 3번), 패밀리타임 1코인(일주일 1번). 한 번 = talents 표 한 줄
// - 2026년 1월부터: 암송 2점(한 달 1번), 패밀리타임 1점(일주일 1번),
//   축복기도문은 주마다 횟수(하루 1번, 0~7)를 적고 한 달 합계로 1~10회 1점 · 11~20회 2점 · 21회 이상 3점
// - 사용(차감): talents 표에 음수로 저장. 시상 합계(상·하반기·전체)는 모은 코인만 센다.
// - 잔액은 해마다 0에서 시작한다: 그해 모은 코인 − 그해 쓴 코인
import type { Data, Talent, TalentKind } from "./types";

export const TALENT = {
  attend: 1,
  verse: { coin: 1, max: 2, per: "month", label: "말씀 암송" },
  prayer: { coin: 1, max: 3, per: "month", label: "축복기도문" },
  family: { coin: 1, max: 1, per: "week", label: "패밀리타임" },
} as const;

/** 2026년 1월부터의 규칙. 날짜·달(yyyy-mm)·연도 모두 받는다 */
export const isNewRule = (date: string | number) => +String(date).slice(0, 4) >= 2026;
const VERSE_NEW = { coin: 2, max: 1, per: "month", label: "말씀 암송" } as const;
export const ruleOf = (kind: "verse" | "prayer" | "family", date: string) => (kind === "verse" && isNewRule(date) ? VERSE_NEW : TALENT[kind]);
/** 하루 한 번이라 일주일에 7회까지 */
export const PRAYER_WEEK_MAX = 7;
/** 한 달 횟수 → 점수 */
export const prayerPoints = (times: number) => Math.min(3, Math.ceil(times / 10));
export const RULE_TEXT = (year: number) =>
  isNewRule(year)
    ? "출석 1점(자동) · 패밀리타임 1점(일주일 1번) · 축복기도문 한 달 1~10회 1점, 11~20회 2점, 21회 이상 3점 · 말씀 암송 2점(한 달 1번)"
    : "출석 1코인(자동) · 패밀리타임 1코인(일주일 1번) · 축복기도문 1코인(한 달 3번) · 말씀 암송 1코인(한 달 2번)";

export type EarnKind = "verse" | "prayer" | "family";
export const KIND_LABEL: Record<TalentKind, string> = { verse: "말씀 암송", prayer: "축복기도문", family: "패밀리타임", spend: "사용", bonus: "추가 코인" };

/** 학생 한 명의 한 해 달란트 */
export interface TalentYear {
  /** 월별(0=1월) 모은 코인 */
  months: number[];
  attend: number[];
  verse: number[]; // 횟수
  prayer: number[]; // 횟수
  family: number[]; // 횟수
  bonus: number[];
  first: number; // 상반기 모은 코인
  second: number; // 하반기 모은 코인
  total: number; // 올해 모은 코인
  spent: number; // 올해 쓴 코인 (양수)
  balance: number; // 남은 코인
}

const empty = (): TalentYear => ({ months: Array(12).fill(0), attend: Array(12).fill(0), verse: Array(12).fill(0), prayer: Array(12).fill(0), family: Array(12).fill(0), bonus: Array(12).fill(0), first: 0, second: 0, total: 0, spent: 0, balance: 0 });

/** 한 해 전체 학생의 달란트를 한 번에 계산한다 (출석 기록·달란트 기록을 한 번씩만 훑는다) */
export function talentYear(d: Data, year: number): Map<string, TalentYear> {
  const out = new Map<string, TalentYear>();
  const get = (sid: string) => {
    let t = out.get(sid);
    if (!t) out.set(sid, (t = empty()));
    return t;
  };
  const y = String(year);
  for (const [key, mark] of Object.entries(d.studentMarks)) {
    if (mark !== "P" || !key.startsWith(y)) continue;
    const [date, sid] = key.split("|");
    const m = +date.slice(5, 7) - 1;
    const t = get(sid);
    t.attend[m] += 1;
    t.months[m] += TALENT.attend;
  }
  for (const r of d.talents ?? []) {
    if (!r.date.startsWith(y)) continue;
    const m = +r.date.slice(5, 7) - 1;
    const t = get(r.studentId);
    if (r.kind === "spend") t.spent += -r.amount;
    else {
      if (r.kind === "verse") t.verse[m] += 1;
      else if (r.kind === "prayer") t.prayer[m] += r.times ?? 1;
      else if (r.kind === "family") t.family[m] += 1;
      else t.bonus[m] += r.amount;
      if (r.kind !== "prayer" || !isNewRule(year)) t.months[m] += r.amount; // 새 규칙의 축복기도문은 아래에서 한 달 합계로 계산
    }
  }
  for (const t of out.values()) {
    if (isNewRule(year)) t.prayer.forEach((n, m) => { t.months[m] += prayerPoints(n); });
    t.first = t.months.slice(0, 6).reduce((a, b) => a + b, 0);
    t.second = t.months.slice(6).reduce((a, b) => a + b, 0);
    t.total = t.first + t.second;
    t.balance = t.total - t.spent;
  }
  return out;
}

export const talentOf = (map: Map<string, TalentYear>, sid: string) => map.get(sid) ?? empty();

/** 한도를 세는 기간: 한 달 한도는 yyyy-mm, 일주일 한도는 그 주 주일 날짜(yyyy-mm-dd) */
export const periodOf = (kind: EarnKind, date: string) => (TALENT[kind].per === "week" ? date : date.slice(0, 7));

/** 그 기간(periodOf)에 이미 체크한 횟수 */
export const periodCount = (d: Data, sid: string, kind: EarnKind, period: string) =>
  (d.talents ?? []).filter((r) => r.studentId === sid && r.kind === kind && r.date.startsWith(period)).reduce((a, r) => a + (r.times ?? 1), 0);

/** 그 주 축복기도문으로 그 달 점수가 몇 점 올랐는지 (학생 상세의 주별 표시용) */
export const prayerGain = (d: Data, sid: string, date: string) => {
  const upTo = (last: string) => (d.talents ?? []).filter((r) => r.studentId === sid && r.kind === "prayer" && r.times && r.date.startsWith(date.slice(0, 7)) && r.date < last).reduce((a, r) => a + r.times!, 0);
  return prayerPoints(upTo(date + "~")) - prayerPoints(upTo(date));
};

/** 학생의 기록 (최신순) */
export const talentHistory = (d: Data, sid: string, year: number): Talent[] =>
  (d.talents ?? []).filter((r) => r.studentId === sid && r.date.startsWith(String(year))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
