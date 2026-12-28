// 달란트 (영아부 전용). 기획: docs/달란트-기획안.md
import { Fragment, useMemo, useState, type PointerEvent } from "react";
import { addWeeks, currentSunday, fmtDot, fmtMD, sundaysOfMonth, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { roster } from "../lib/stats";
import { addTalent, canTalent, classShort, halfReset, resetTalentHalf, setPrayer, undoTalent, undoTalentReset, useData } from "../lib/store";
import { isNewRule, KIND_LABEL, periodCount, periodOf, PRAYER_WEEK_MAX, prayerGain, prayerPoints, RULE_TEXT, ruleOf, TALENT, talentHistory, talentOf, talentYear, type EarnKind } from "../lib/talents";
import type { Student } from "../lib/types";
import { Avatar, Button, Icon, Sheet } from "../ui";
import { CountPick } from "../ui/Pickers";
import { AppBar, ClassPicker, Phone, TEACHER_TABS, useMyClass } from "./Shell";

const say = (e: string | null, ok?: string) => (e ? toast(e, "error") : ok && toast(ok));

/** 그 달 체크를 넣을 날짜: 이번 주일이 그 달이면 이번 주일, 아니면 그 달의 마지막 주일(오늘 이전) */
export function talentDateFor(month: string): string {
  const cur = currentSunday();
  if (cur.startsWith(month)) return cur;
  const list = sundaysOfMonth(+month.slice(0, 4), +month.slice(5, 7)).filter((x) => x <= cur);
  return list[list.length - 1] ?? `${month}-01`;
}

/** 표 머리글: 주일마다 출석·패밀리타임(·축복 횟수) 한 묶음 | 2025년까지 축복1~3·암송1~2, 2026년부터 축복 점수·암송 */
export function TalentHead({ sundays, first, fresh }: { sundays: string[]; first?: boolean; fresh?: boolean }) {
  return (
    <>
      {sundays.map((dt, i) => (
        <Fragment key={dt}>
          <th className={`tc-h ${first || i > 0 ? "tc-sep" : ""}`}>출석<span className="t-xs muted">{fmtMD(dt)}</span></th>
          <th className="tc-h">패밀리<span className="t-xs muted">{fmtMD(dt)}</span></th>
          {fresh && <th className="tc-h tc-pray">축복<span className="t-xs muted">{fmtMD(dt)}</span></th>}
        </Fragment>
      ))}
      {fresh ? <><th className="tc-h tc-sep">축복<span className="t-xs muted">월 합계</span></th><th className="tc-h tc-sep">암송<span className="t-xs muted">2점</span></th></> : (
        <>
          {Array.from({ length: TALENT.prayer.max }, (_, i) => <th key={`p${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>축복{i + 1}</th>)}
          {Array.from({ length: TALENT.verse.max }, (_, i) => <th key={`v${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>암송{i + 1}</th>)}
        </>
      )}
    </>
  );
}

/** 학생 한 명의 한 달 체크 칸들. 출석은 출석 기록을 그대로 보여 주고(자동), 패밀리타임·축복·암송은 눌러서 체크한다 */
export function TalentCells({ student, month, sundays, first }: { student: Student; month: string; sundays: string[]; first?: boolean }) {
  const d = useData();
  const can = canTalent(student.id);
  const fresh = isNewRule(month);
  const monthTimes = fresh ? periodCount(d, student.id, "prayer", month) : 0;
  // week: 패밀리타임처럼 주마다 세는 항목은 그 주일 날짜, 없으면 한 달 단위
  const box = (kind: EarnKind, i: number, sep = i === 0, week?: string) => {
    const period = week ?? month;
    const n = periodCount(d, student.id, kind, period);
    const on = i < n;
    const label = `${TALENT[kind].label} ${week ? fmtMD(week) : i + 1}`;
    return (
      <td key={`${kind}${week ?? i}`} className={`tc ${sep ? "tc-sep" : ""}`}>
        <button
          type="button"
          className={`tc-box ${on ? "on" : ""}`}
          aria-pressed={on}
          aria-label={`${student.name} ${label}`}
          disabled={!can || (!on && i > n)}
          onClick={() => say(on ? undoTalent(student.id, kind, period) : addTalent(student.id, kind, week ?? talentDateFor(month)))}
        >
          {on && <Icon name="check" size={13} stroke={3} />}
        </button>
      </td>
    );
  };
  return (
    <>
      {sundays.map((dt, i) => {
        const p = d.studentMarks[`${dt}|${student.id}`] === "P";
        return (
          <Fragment key={dt}>
            <td className={`tc ${first || i > 0 ? "tc-sep" : ""}`}>
              <span className={`tc-box auto ${p ? "on" : ""}`} title="출석체크하면 자동으로 체크됩니다">{p && <Icon name="check" size={13} stroke={3} />}</span>
            </td>
            {box("family", 0, false, dt)}
            {fresh && (
              <td className="tc tc-pray">
                <CountPick className="tc-count" label={`${student.name} 축복기도문 · ${fmtMD(dt)} 주`} value={periodCount(d, student.id, "prayer", dt)} max={PRAYER_WEEK_MAX} disabled={!can} onChange={(n) => say(setPrayer(student.id, dt, n))} />
              </td>
            )}
          </Fragment>
        );
      })}
      {fresh ? <><td className="tc tc-sep num">{monthTimes ? <span className="tc-sum"><strong className="sb">{prayerPoints(monthTimes)}점</strong><small className="muted">{monthTimes}회</small></span> : <span className="muted">-</span>}</td>{box("verse", 0)}</> : (
        <>
          {Array.from({ length: TALENT.prayer.max }, (_, i) => box("prayer", i))}
          {Array.from({ length: TALENT.verse.max }, (_, i) => box("verse", i))}
        </>
      )}
    </>
  );
}

/** 출석 탭: 패밀리타임 +1 · 축복기도문 +1 · 암송 +1 버튼 (패밀리타임은 그 주, 나머지는 그 주일이 든 달에서 센다). 횟수가 다 차면 다 찼다고만 알린다 */
export function TalentQuick(p: { student: Student; date: string }) {
  return isNewRule(p.date) ? <QuickNew {...p} /> : <QuickOld {...p} />;
}

/** 2026년부터: 횟수와 점수는 한 달 기준. 패밀리타임·암송은 다시 누르면 취소, 축복기도문은 고른 주의 횟수를 − + 로 바꾼다 */
function QuickNew({ student, date }: { student: Student; date: string }) {
  const d = useData();
  const can = canTalent(student.id);
  const month = date.slice(0, 7);
  const week = periodCount(d, student.id, "prayer", date);
  const total = periodCount(d, student.id, "prayer", month);
  const set = (n: number) => say(setPrayer(student.id, date, n));
  return (
    <div className="tq2">
      {(["family", "verse"] as const).map((k) => {
        const rule = ruleOf(k, date);
        const period = periodOf(k, date);
        const on = periodCount(d, student.id, k, period) > 0;
        const n = periodCount(d, student.id, k, month);
        const max = rule.per === "week" ? sundaysOfMonth(+month.slice(0, 4), +month.slice(5)).length : rule.max;
        const name = k === "verse" ? "암송" : rule.label;
        return (
          <button key={k} type="button" className={`tq ${on ? "on" : ""}`} disabled={!can} aria-pressed={on} aria-label={`${student.name} ${rule.label}, 이번 달 ${n}/${max}, ${n * rule.coin}점`}
            onClick={() => (on ? say(undoTalent(student.id, k, period), `${student.name} ${name} 체크를 취소했습니다.`) : say(addTalent(student.id, k, date)))}>
            <span>{on && <Icon name="check" size={12} stroke={3} />} {name} {n}/{max}</span>
            <small>{n * rule.coin}점</small>
          </button>
        );
      })}
      <div className={`tq-step ${week ? "on" : ""}`} role="group" aria-label={`${student.name} 축복기도문`}>
        <button type="button" aria-label="축복기도문 1회 빼기" disabled={!can || week <= 0} onClick={() => set(week - 1)}><Icon name="minus" size={18} stroke={2.4} /></button>
        <CountPick className="tq-mid" label={`${student.name} 축복기도문 · ${fmtMD(date)} 주`} value={week} max={PRAYER_WEEK_MAX} disabled={!can} onChange={set}>
          <span>축복기도문 {date === currentSunday() ? "이번 주" : `${fmtMD(date)} 주`} {week}회</span>
          <small>{+month.slice(5)}월 누적 {total}회 · {prayerPoints(total)}점</small>
        </CountPick>
        <button type="button" aria-label="축복기도문 1회 더하기" disabled={!can} onClick={() => (week < PRAYER_WEEK_MAX ? set(week + 1) : toast(`하루 한 번이라 일주일에 ${PRAYER_WEEK_MAX}회까지입니다.`))}><Icon name="plus" size={18} stroke={2.4} /></button>
      </div>
    </div>
  );
}

function QuickOld({ student, date }: { student: Student; date: string }) {
  const d = useData();
  const can = canTalent(student.id);
  return (
    <>
      {(["family", "prayer", "verse"] as const).map((k) => {
        const n = periodCount(d, student.id, k, periodOf(k, date));
        const { max, per, label } = TALENT[k];
        // 버튼의 횟수는 모두 한 달 기준. 패밀리타임은 그 달 주일 수(4~5)만큼 할 수 있다. 색은 이번 주에 체크했는지를 보여 준다
        const month = date.slice(0, 7);
        const shown = per === "week" ? periodCount(d, student.id, k, month) : n;
        const shownMax = per === "week" ? max * sundaysOfMonth(+month.slice(0, 4), +month.slice(5)).length : max;
        return (
          <button
            key={k}
            type="button"
            className={`tq ${n > 0 ? "on" : ""}`}
            disabled={!can}
            aria-label={`${student.name} ${label} +1, 이번 달 ${shown}/${shownMax}${per === "week" ? (n ? ", 이번 주 체크함" : ", 이번 주 체크 안 함") : ""}`}
            onClick={() => {
              if (n < max) return say(addTalent(student.id, k, date));
              toast(per === "week" ? `${fmtMD(date)} 주일 ${label}은 이미 체크했습니다. 일주일에 ${max}번까지입니다.` : `${+date.slice(5, 7)}월 ${label}은 ${max}번이 다 찼습니다.`);
            }}
          >
            {k === "verse" ? "암송" : label} +1<small>{shown}/{shownMax}</small>
          </button>
        );
      })}
    </>
  );
}

/** 표 머리글을 마우스로 잡고 끌면 표가 좌우로 움직인다. 손가락은 브라우저의 원래 스크롤에 맡긴다 */
function dragScroll(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  const head = e.currentTarget;
  const wrap = head.closest<HTMLElement>(".tablewrap");
  if (!wrap) return;
  e.preventDefault(); // 글자가 선택되지 않게
  const x0 = e.clientX;
  const left0 = wrap.scrollLeft;
  const move = (ev: globalThis.PointerEvent) => { wrap.scrollLeft = left0 - (ev.clientX - x0); };
  const end = () => {
    head.classList.remove("dragging");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  head.classList.add("dragging");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** 학생 × (월마다 주일별 출석+패밀리타임·축복1~3·암송1~2) 체크표. 교사 달란트 화면(한 달)과 관리자 달란트 현황(1년)이 함께 쓴다 */
export function TalentGrid({ students, year, months, onOpen, totals, showClass }: { students: Student[]; year: number; months: number[]; onOpen?: (s: Student) => void; totals?: boolean; /** 여러 반이 섞인 목록(관리자)에서만 이름 아래에 반을 보여 준다 */ showClass?: boolean }) {
  const d = useData();
  const map = useMemo(() => talentYear(d, year), [d, year]);
  const cur = currentSunday();
  const fresh = isNewRule(year);
  const cols = months.map((m) => ({ m, key: `${year}-${String(m).padStart(2, "0")}`, sundays: sundaysOfMonth(year, m).filter((x) => x <= cur) }));
  return (
    <table className={`tbl year-grid tc-tbl tc-grid ${months.length === 1 ? "single" : ""}`}>
      <thead className="drag-x" onPointerDown={dragScroll}>
        {months.length > 1 && <tr className="month-row">
          <th className="stick s1" />
          {cols.map((c) => <th key={c.m} data-m={c.m} colSpan={fresh ? c.sundays.length * 3 + 3 : c.sundays.length * 2 + TALENT.prayer.max + TALENT.verse.max + 1} className="c month">{c.m}월</th>)}
          {totals && <th colSpan={4} className="c month">합계</th>}
        </tr>}
        <tr>
          <th className="stick s1">학생</th>
          {cols.map((c) => (
            <TalentMonthHead key={c.m} sundays={c.sundays} fresh={fresh} />
          ))}
          {totals && <><th className="tc-h tc-sep">상반기</th><th className="tc-h">하반기</th><th className="tc-h">전체</th><th className="tc-h">지금</th></>}
        </tr>
      </thead>
      <tbody>
        {students.map((s) => {
          const t = talentOf(map, s.id);
          const c = d.classes.find((x) => x.id === s.classId);
          return (
            <tr key={s.id}>
              <td className="stick s1" style={onOpen ? { cursor: "pointer" } : undefined} onClick={onOpen ? () => onOpen(s) : undefined}>
                <span className="col g2"><strong className="sb ellipsis">{s.name}</strong><span className="t-xs muted ellipsis">{showClass && c ? `${classShort(c)} · ` : ""}지금 {t.balance}</span></span>
              </td>
              {cols.map((col) => (
                <TalentMonthCells key={col.m} student={s} month={col.key} sundays={col.sundays} coins={t.months[col.m - 1]} />
              ))}
              {totals && <><td className="tc tc-sep num sb">{t.first}</td><td className="tc num sb">{t.second}</td><td className="tc num sb">{t.total}</td><td className="tc num sb c-primary">{t.balance}</td></>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
function TalentMonthHead({ sundays, fresh }: { sundays: string[]; fresh: boolean }) {
  return <><TalentHead sundays={sundays} first fresh={fresh} /><th className="tc-h tc-sep tc-month">{fresh ? <>월<span className="t-xs muted">점수</span></> : "코인"}</th></>;
}
function TalentMonthCells({ student, month, sundays, coins }: { student: Student; month: string; sundays: string[]; coins: number }) {
  return <><TalentCells student={student} month={month} sundays={sundays} first /><td className="tc tc-sep tc-month num sb">{coins || <span className="muted">-</span>}</td></>;
}

/** 교사 화면: 담당 반 학생별 달란트 체크표 (한 달씩) */
export function TalentPage() {
  const d = useData();
  const { cls } = useMyClass();
  const cur = currentSunday();
  const year = +cur.slice(0, 4);
  const list = cls ? roster(d, cls.id) : [];
  const maxM = +cur.slice(5, 7);
  return (
    <Phone tabs={TEACHER_TABS}>
      <AppBar title="달란트" back right={<ClassPicker />} />
      <div className="mbody">
        <strong className="t-base b">{year}년</strong>
        <p className="t-xs muted">{RULE_TEXT(year)}. 칸을 누르면 바로 저장됩니다. 출석 탭의 버튼으로도 체크할 수 있습니다. 표를 옆으로 밀거나 맨 윗줄(날짜)을 끌면 1월부터 볼 수 있습니다.</p>
        <div className="card tablewrap tc-wrap year-wrap" ref={(el) => {
          // 처음 열 때 이번 달 첫 칸이 이름 칸 바로 옆에 오게
          if (!el || el.dataset.scrolled) return;
          const th = el.querySelector<HTMLElement>(`th[data-m="${maxM}"]`);
          const name = el.querySelector<HTMLElement>("th.stick");
          if (!th) return;
          el.dataset.scrolled = "1";
          el.scrollLeft += th.getBoundingClientRect().left - (name?.getBoundingClientRect().right ?? el.getBoundingClientRect().left);
        }}>
          {list.length ? <TalentGrid students={list} year={year} months={Array.from({ length: maxM }, (_, i) => i + 1)}totals /> : <p className="empty">담당 반에 학생이 없습니다.</p>}
        </div>
      </div>
    </Phone>
  );
}

/** 학생 상세: 최근 달란트 기록 (최근 출석 기록처럼 최근 6주일 + 합계) */
export function RecentTalents({ student }: { student: Student }) {
  const d = useData();
  const cur = currentSunday();
  const year = +cur.slice(0, 4);
  const t = talentOf(useMemo(() => talentYear(d, year), [d, year]), student.id);
  const dates = Array.from({ length: 6 }, (_, i) => addWeeks(cur, i - 5)).filter((x) => x.startsWith(String(year)));
  const coinsOn = (dt: string) => {
    const p = d.studentMarks[`${dt}|${student.id}`] === "P" ? TALENT.attend : 0;
    return p + prayerGain(d, student.id, dt) + (d.talents ?? []).filter((r) => r.studentId === student.id && r.date === dt && r.amount > 0).reduce((a, r) => a + r.amount, 0);
  };
  const half = +cur.slice(5, 7) <= 6;
  return (
    <div className="card pad col g12">
      <div className="row between" style={{ width: "100%" }}>
        {dates.map((dt) => {
          const n = coinsOn(dt);
          return (
            <div key={dt} className="col center g8">
              <span className="t-xs muted">{fmtMD(dt)}</span>
              <strong className={`num ${n ? "c-primary" : "muted"}`}>{n ? `+${n}` : "-"}</strong>
            </div>
          );
        })}
      </div>
      <div className="row between t-sm" style={{ width: "100%", borderTop: "1px solid var(--border)", paddingTop: 10 }}>
        <span>{half ? "상반기" : "하반기"} <strong className="num">{half ? t.first : t.second}</strong></span>
        <span>올해 <strong className="num">{t.total}</strong></span>
        <span>지금 <strong className="num c-primary">{t.balance}</strong></span>
      </div>
    </div>
  );
}
