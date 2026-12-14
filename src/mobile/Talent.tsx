// 달란트 (영아부 전용). 기획: docs/달란트-기획안.md
import { useMemo, useState } from "react";
import { addWeeks, currentSunday, fmtDot, fmtMD, sundaysOfMonth, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { roster } from "../lib/stats";
import { addTalent, canTalent, classShort, halfReset, resetTalentHalf, undoTalent, undoTalentReset, useData } from "../lib/store";
import { KIND_LABEL, monthCount, TALENT, talentHistory, talentOf, talentYear, type EarnKind } from "../lib/talents";
import type { Student } from "../lib/types";
import { Avatar, Button, Icon, Sheet } from "../ui";
import { AppBar, ClassPicker, Phone, TEACHER_TABS, useMyClass } from "./Shell";

const say = (e: string | null, ok?: string) => (e ? toast(e, "error") : ok && toast(ok));

/** 그 달 체크를 넣을 날짜: 이번 주일이 그 달이면 이번 주일, 아니면 그 달의 마지막 주일(오늘 이전) */
export function talentDateFor(month: string): string {
  const cur = currentSunday();
  if (cur.startsWith(month)) return cur;
  const list = sundaysOfMonth(+month.slice(0, 4), +month.slice(5, 7)).filter((x) => x <= cur);
  return list[list.length - 1] ?? `${month}-01`;
}

/** 표 머리글: 출석(주일별) | 축복1~3 | 암송1~2 */
export function TalentHead({ sundays, first }: { sundays: string[]; first?: boolean }) {
  return (
    <>
      {sundays.map((dt, i) => <th key={dt} className={`tc-h ${first && i === 0 ? "tc-sep" : ""}`}>출석<span className="t-xs muted">{fmtMD(dt)}</span></th>)}
      {Array.from({ length: TALENT.prayer.max }, (_, i) => <th key={`p${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>축복{i + 1}</th>)}
      {Array.from({ length: TALENT.verse.max }, (_, i) => <th key={`v${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>암송{i + 1}</th>)}
    </>
  );
}

/** 학생 한 명의 한 달 체크 칸들. 출석은 출석 기록을 그대로 보여 주고(자동), 축복·암송은 눌러서 체크한다 */
export function TalentCells({ student, month, sundays, first }: { student: Student; month: string; sundays: string[]; first?: boolean }) {
  const d = useData();
  const can = canTalent(student.id);
  const box = (kind: EarnKind, i: number) => {
    const n = monthCount(d, student.id, kind, month);
    const on = i < n;
    const label = `${TALENT[kind].label} ${i + 1}`;
    return (
      <td key={`${kind}${i}`} className={`tc ${i === 0 ? "tc-sep" : ""}`}>
        <button
          type="button"
          className={`tc-box ${on ? "on" : ""}`}
          aria-pressed={on}
          aria-label={`${student.name} ${label}`}
          disabled={!can || (!on && i > n)}
          onClick={() => say(on ? undoTalent(student.id, kind, month) : addTalent(student.id, kind, talentDateFor(month)))}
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
          <td key={dt} className={`tc ${first && i === 0 ? "tc-sep" : ""}`}>
            <span className={`tc-box auto ${p ? "on" : ""}`} title="출석체크하면 자동으로 체크됩니다">{p && <Icon name="check" size={13} stroke={3} />}</span>
          </td>
        );
      })}
      {Array.from({ length: TALENT.prayer.max }, (_, i) => box("prayer", i))}
      {Array.from({ length: TALENT.verse.max }, (_, i) => box("verse", i))}
    </>
  );
}

/** 학생 한 명의 달란트 레이어. date: 체크할 주일 (그 달 기준으로 센다) */
function classShortOf(st: Student) {
  const c = useData().classes.find((x) => x.id === st.classId);
  return c ? classShort(c) : "";
}

export function TalentSheet({ student, date, onClose }: { student: Student; date: string; onClose: () => void }) {
  const d = useData();
  const year = +date.slice(0, 4);
  const [month, setMonth] = useState(date.slice(0, 7));
  const m = +month.slice(5, 7) - 1;
  const mi = m;
  const sundays = sundaysOfMonth(year, m + 1).filter((x) => x <= currentSunday());
  const t = talentOf(useMemo(() => talentYear(d, year), [d, year]), student.id);
  const can = canTalent(student.id);
  const r1 = halfReset(student.id, year, 1);
  const r2 = halfReset(student.id, year, 2);

  return (
    <Sheet onClose={onClose}>
      <div className="row g12">
        <Avatar name={student.name} photo={student.photo} />
        <div className="col g2 grow">
          <strong className="t-lg b">{student.name} 달란트</strong>
          <span className="muted">{classShortOf(student)}</span>
        </div>
      </div>
      <div className="row between">
        <button type="button" className="icon-btn" aria-label="이전 달" disabled={mi === 0} onClick={() => setMonth(`${year}-${String(mi).padStart(2, "0")}`)}><Icon name="left" size={16} /></button>
        <strong className="t-base b">{year}년 {mi + 1}월</strong>
        <button type="button" className="icon-btn" aria-label="다음 달" disabled={mi >= 11 || `${year}-${String(mi + 2).padStart(2, "0")}` > currentSunday().slice(0, 7)} onClick={() => setMonth(`${year}-${String(mi + 2).padStart(2, "0")}`)}><Icon name="right" size={16} /></button>
      </div>
      <div className="tablewrap tc-wrap">
        <table className="tc-tbl">
          <thead><tr><TalentHead sundays={sundays} /></tr></thead>
          <tbody><tr><TalentCells student={student} month={month} sundays={sundays} /></tr></tbody>
        </table>
      </div>
      <p className="t-xs muted">출석 {TALENT.attend}코인은 출석체크하면 자동 · 축복기도문 {TALENT.prayer.coin}코인(한 달 {TALENT.prayer.max}번) · 말씀 암송 {TALENT.verse.coin}코인(한 달 {TALENT.verse.max}번). 칸을 누르면 바로 저장됩니다.</p>
      <div className="col g6 tl-sum">
        <div className="row between"><span>{m + 1}월 모은 코인</span><strong className="num">{t.months[m]}</strong></div>
        <div className="row between"><span>상반기 모은 코인 <span className="t-xs muted">시상 기준</span>{r1 > 0 && <span className="badge neutral" style={{ marginLeft: 6 }}>리셋됨</span>}</span><strong className="num">{t.first}</strong></div>
        <div className="row between"><span>하반기 모은 코인 <span className="t-xs muted">시상 기준</span>{r2 > 0 && <span className="badge neutral" style={{ marginLeft: 6 }}>리셋됨</span>}</span><strong className="num">{t.second}</strong></div>
        <div className="row between tl-left"><span className="sb">지금 달란트</span><strong className="num t-lg">{t.balance}</strong></div>
      </div>
      <div className="row g8">
        {([1, 2] as const).map((h) => {
          const done = (h === 1 ? r1 : r2) > 0;
          const name = h === 1 ? "상반기" : "하반기";
          return (
            <Button
              key={h}
              variant="outline"
              className="grow"
              disabled={!can || (!done && (h === 1 ? t.first : t.second) === 0)}
              onClick={() => {
                if (done) { if (confirm(`${student.name}의 ${year}년 ${name} 리셋을 취소할까요?`)) say(undoTalentReset(student.id, year, h), `${name} 리셋을 취소했습니다.`); }
                else if (confirm(`${student.name}의 ${year}년 ${name} 달란트를 0으로 리셋할까요?\n(시상용 ${name} 합계는 그대로 남습니다)`)) say(resetTalentHalf(student.id, year, h), `${name} 달란트를 리셋했습니다.`);
              }}
            >
              {done ? `${name} 리셋 취소` : `${name} 리셋`}
            </Button>
          );
        })}
        <Button className="grow" onClick={onClose}>닫기</Button>
      </div>
      <p className="row g6 t-xs muted"><Icon name="lock" size={14} />달란트는 담당 교사와 관리자만 볼 수 있습니다.</p>
    </Sheet>
  );
}

/** 학생 × (월마다 출석 날짜·축복1~3·암송1~2) 체크표. 교사 달란트 화면(한 달)과 관리자 달란트 현황(1년)이 함께 쓴다 */
export function TalentGrid({ students, year, months, onOpen, totals }: { students: Student[]; year: number; months: number[]; onOpen: (s: Student) => void; totals?: boolean }) {
  const d = useData();
  const map = useMemo(() => talentYear(d, year), [d, year]);
  const cur = currentSunday();
  const cols = months.map((m) => ({ m, key: `${year}-${String(m).padStart(2, "0")}`, sundays: sundaysOfMonth(year, m).filter((x) => x <= cur) }));
  return (
    <table className={`tbl year-grid tc-tbl tc-grid ${months.length === 1 ? "single" : ""}`}>
      <thead>
        {months.length > 1 && <tr className="month-row">
          <th className="stick s1" />
          {cols.map((c) => <th key={c.m} colSpan={c.sundays.length + TALENT.prayer.max + TALENT.verse.max + 1} className="c month">{c.m}월</th>)}
          {totals && <th colSpan={4} className="c month">합계</th>}
        </tr>}
        <tr>
          <th className="stick s1">학생</th>
          {cols.map((c) => (
            <TalentMonthHead key={c.m} sundays={c.sundays} />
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
              <td className="stick s1" style={{ cursor: "pointer" }} onClick={() => onOpen(s)}>
                <span className="col g2"><strong className="sb ellipsis">{s.name}</strong><span className="t-xs muted ellipsis">{c ? classShort(c) : ""} · 지금 {t.balance}</span></span>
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
function TalentMonthHead({ sundays }: { sundays: string[] }) {
  return <><TalentHead sundays={sundays} first /><th className="tc-h tc-sep">코인</th></>;
}
function TalentMonthCells({ student, month, sundays, coins }: { student: Student; month: string; sundays: string[]; coins: number }) {
  return <><TalentCells student={student} month={month} sundays={sundays} first /><td className="tc tc-sep num sb">{coins || <span className="muted">-</span>}</td></>;
}

/** 교사 화면: 담당 반 학생별 달란트 체크표 (한 달씩) */
export function TalentPage() {
  const d = useData();
  const { cls } = useMyClass();
  const cur = currentSunday();
  const year = +cur.slice(0, 4);
  const [m, setM] = useState(+cur.slice(5, 7));
  const [open, setOpen] = useState<Student | null>(null);
  const list = cls ? roster(d, cls.id) : [];
  const maxM = +cur.slice(5, 7);
  return (
    <Phone tabs={TEACHER_TABS}>
      <AppBar title="달란트" back right={<ClassPicker />} />
      <div className="mbody">
        <div className="row between">
          <button type="button" className="icon-btn" aria-label="이전 달" disabled={m <= 1} onClick={() => setM(m - 1)}><Icon name="left" size={16} /></button>
          <strong className="t-base b">{year}년 {m}월</strong>
          <button type="button" className="icon-btn" aria-label="다음 달" disabled={m >= maxM} onClick={() => setM(m + 1)}><Icon name="right" size={16} /></button>
        </div>
        <p className="t-xs muted">출석 1코인(자동) · 축복기도문 3코인(한 달 3번) · 말씀 암송 2코인(한 달 2번). 칸을 누르면 바로 저장되고, 이름을 누르면 합계·리셋을 봅니다.</p>
        <div className="card tablewrap tc-wrap">
          {list.length ? <TalentGrid students={list} year={year} months={[m]} onOpen={setOpen} /> : <p className="empty">담당 반에 학생이 없습니다.</p>}
        </div>
      </div>
      {open && <TalentSheet student={open} date={`${year}-${String(m).padStart(2, "0")}-01` > cur ? cur : (sundaysOfMonth(year, m).filter((x) => x <= cur).pop() ?? cur)} onClose={() => setOpen(null)} />}
    </Phone>
  );
}

/** 학생 상세: 최근 달란트 기록 (최근 출석 기록처럼 최근 6주일 + 합계) */
export function RecentTalents({ student, onOpen }: { student: Student; onOpen: () => void }) {
  const d = useData();
  const cur = currentSunday();
  const year = +cur.slice(0, 4);
  const t = talentOf(useMemo(() => talentYear(d, year), [d, year]), student.id);
  const dates = Array.from({ length: 6 }, (_, i) => addWeeks(cur, i - 5)).filter((x) => x.startsWith(String(year)));
  const coinsOn = (dt: string) => {
    const p = d.studentMarks[`${dt}|${student.id}`] === "P" ? TALENT.attend : 0;
    return p + (d.talents ?? []).filter((r) => r.studentId === student.id && r.date === dt && r.amount > 0).reduce((a, r) => a + r.amount, 0);
  };
  const half = +cur.slice(5, 7) <= 6;
  return (
    <button type="button" className="card pad col g12" style={{ color: "inherit", textAlign: "left" }} onClick={onOpen}>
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
        <span>남은 코인 <strong className="num c-primary">{t.balance}</strong></span>
      </div>
    </button>
  );
}
