import { todayISO, toISO, ym } from "./date";
import type { CalendarEvent, Data } from "./types";

/** 일정 태그. id 는 DB에 저장되는 값이라 바꾸지 않는다. 태그를 더할 때는 여기만 고친다 (SQL 필요 없음) */
export const EVENT_TAGS = [
  { id: "worship", label: "예배", bg: "#e6e3fb", fg: "#43389c" },
  { id: "event", label: "행사", bg: "#fdeec9", fg: "#7a4b00" },
  { id: "prep", label: "행사준비", bg: "#fde3d3", fg: "#8a3a0c" },
  { id: "teacher", label: "교사 모임", bg: "#dcf3e6", fg: "#17603a" },
  { id: "small", label: "소그룹모임", bg: "#d6eff3", fg: "#0d5a68" },
  { id: "edu", label: "교육", bg: "#dfeafb", fg: "#1c4f8f" },
  { id: "etc", label: "기타", bg: "#e9e8e6", fg: "#4d4a46" },
] as const;
export const DEFAULT_TAG = "event";
export const tagOf = (id: string) => EVENT_TAGS.find((t) => t.id === id) ?? EVENT_TAGS[EVENT_TAGS.length - 1];

export const EVENT_TITLE_MAX = 40;
export const EVENT_MEMO_MAX = 1000;

const DAY = 86400000;
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const ms = (iso: string) => Date.parse(iso + "T00:00:00Z");

export const addDays = (iso: string, n: number) => toISO(new Date(ms(iso) + n * DAY));
export const diffDays = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
export const weekday = (iso: string) => new Date(ms(iso)).getUTCDay();
export const weekStart = (iso: string) => addDays(iso, -weekday(iso));
export const weekDays = (iso: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(iso), i));
export const monthOf = (iso: string) => iso.slice(0, 7);
/** "2027-01" 에서 n달 옮긴다 */
export const addMonths = (month: string, n: number) => toISO(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))).slice(0, 7);
export const monthTitle = (month: string) => `${+month.slice(0, 4)}년 ${+month.slice(5, 7)}월`;
export const dayTitle = (iso: string) => `${ym(iso).m}월 ${ym(iso).d}일 (${WD[weekday(iso)]})`;
/** 달을 옮겼을 때 고를 날: 이번 달이면 오늘, 아니면 1일 */
export const firstPick = (month: string) => (monthOf(todayISO()) === month ? todayISO() : `${month}-01`);

/** 그 달을 덮는 주 목록 (일요일 시작) */
export function monthWeeks(month: string): string[][] {
  const out: string[][] = [];
  let d = weekStart(`${month}-01`);
  do {
    out.push(weekDays(d));
    d = addDays(d, 7);
  } while (monthOf(d) === month);
  return out;
}

export const byTime = (a: CalendarEvent, b: CalendarEvent) =>
  a.startDate.localeCompare(b.startDate) || b.endDate.localeCompare(a.endDate) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.createdAt.localeCompare(b.createdAt);
export const eventsBetween = (d: Data, from: string, to: string) => (d.events ?? []).filter((e) => e.startDate <= to && e.endDate >= from).sort(byTime);
/** 그날 목록: 하루 종일·여러 날 일정이 먼저, 그다음 시간순 */
export const eventsOn = (d: Data, day: string) => eventsBetween(d, day, day).sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? "") || byTime(a, b));

/** 한 주 안에서 겹치지 않게 줄(lane)을 정한다 */
export function layoutWeek(events: CalendarEvent[], days: string[]) {
  const free: string[] = [];
  return events.filter((e) => e.startDate <= days[6] && e.endDate >= days[0]).sort(byTime).map((e) => {
    const from = e.startDate < days[0] ? days[0] : e.startDate;
    const to = e.endDate > days[6] ? days[6] : e.endDate;
    let lane = free.findIndex((end) => end < from);
    if (lane < 0) lane = free.length;
    free[lane] = to;
    return { e, lane, col: diffDays(days[0], from) + 1, span: diffDays(from, to) + 1, head: from === e.startDate, tail: to === e.endDate };
  });
}

export function fmtHM(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
}
export const timeText = (e: CalendarEvent) => (e.startTime ? `${fmtHM(e.startTime)}${e.endTime ? ` ~ ${fmtHM(e.endTime)}` : ""}` : "하루 종일");
export const periodText = (e: CalendarEvent) => (e.startDate === e.endDate ? dayTitle(e.startDate) : `${dayTitle(e.startDate)} ~ ${dayTitle(e.endDate)}`);

/** 고를 수 있는 시각: 오전 6시 ~ 오후 11시 30분, 30분 단위 */
export const TIMES = Array.from({ length: 36 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
/** 1시간 뒤. 밤 11시 30분을 넘으면 비운다 */
export const hourLater = (t: string) => TIMES[TIMES.indexOf(t) + 2] ?? null;
