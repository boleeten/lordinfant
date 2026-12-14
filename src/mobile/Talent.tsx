// 달란트 (영아부 전용). 기획: docs/달란트-기획안.md
import { useMemo, useState } from "react";
import { addWeeks, currentSunday, fmtDot, fmtMD, sundaysOfMonth, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { roster } from "../lib/stats";
import { addTalent, canTalent, classShort, removeTalent, spendTalent, undoTalent, useData } from "../lib/store";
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
export function TalentHead({ sundays }: { sundays: string[] }) {
  return (
    <>
      {sundays.map((dt) => <th key={dt} className="tc-h">출석<span className="t-xs muted">{fmtMD(dt)}</span></th>)}
      {Array.from({ length: TALENT.prayer.max }, (_, i) => <th key={`p${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>축복{i + 1}</th>)}
      {Array.from({ length: TALENT.verse.max }, (_, i) => <th key={`v${i}`} className={`tc-h ${i === 0 ? "tc-sep" : ""}`}>암송{i + 1}</th>)}
    </>
  );
}

/** 학생 한 명의 한 달 체크 칸들. 출석은 출석 기록을 그대로 보여 주고(자동), 축복·암송은 눌러서 체크한다 */
export function TalentCells({ student, month, sundays }: { student: Student; month: string; sundays: string[] }) {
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
          {on && <Icon name="check" size={16} stroke={3} />}
        </button>
      </td>
    );
  };
  return (
    <>
      {sundays.map((dt) => {
        const p = d.studentMarks[`${dt}|${student.id}`] === "P";
        return (
          <td key={dt} className="tc">
            <span className={`tc-box auto ${p ? "on" : ""}`} title="출석체크하면 자동으로 체크됩니다">{p && <Icon name="check" size={16} stroke={3} />}</span>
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
  const [spending, setSpending] = useState(false);
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [showLog, setShowLog] = useState(false);
  const log = talentHistory(d, student.id, year);
  const half = m < 6 ? "상반기" : "하반기";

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
        <div className="row between"><span>{half} 모은 코인 <span className="t-xs muted">시상 기준</span></span><strong className="num">{m < 6 ? t.first : t.second}</strong></div>
        <div className="row between"><span>{year}년 모은 코인</span><strong className="num">{t.total}</strong></div>
        <div className="row between"><span>쓴 코인</span><strong className="num">{t.spent ? `-${t.spent}` : 0}</strong></div>
        <div className="row between tl-left"><span className="sb">남은 코인</span><strong className="num t-lg">{t.balance}</strong></div>
      </div>
      {spending ? (
        <div className="col g8">
          <span className="label">사용(차감)</span>
          <div className="row g8">
            <label className="input m" style={{ width: 110 }}><input inputMode="numeric" placeholder="코인" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} aria-label="사용할 코인" /></label>
            <label className="input m grow"><input placeholder="메모 (예: 12월 달란트 시장)" value={memo} maxLength={40} onChange={(e) => setMemo(e.target.value)} aria-label="메모" /></label>
          </div>
          <div className="row g8">
            <Button variant="outline" onClick={() => setSpending(false)}>취소</Button>
            <Button
              className="grow"
              disabled={!amount}
              onClick={() => {
                const e = spendTalent(student.id, Number(amount), memo, todayISO().slice(0, 4) === String(year) ? todayISO() : date);
                say(e, `${amount}코인을 사용 처리했습니다.`);
                if (!e) { setSpending(false); setAmount(""); setMemo(""); }
              }}
            >
              사용 처리
            </Button>
          </div>
        </div>
      ) : (
        <div className="row g8">
          <Button variant="outline" disabled={!can || t.balance <= 0} onClick={() => setSpending(true)}>사용(차감)</Button>
          <Button variant="outline" onClick={() => setShowLog(!showLog)}>{showLog ? "내역 닫기" : "내역 보기"}</Button>
          <Button className="grow" onClick={onClose}>닫기</Button>
        </div>
      )}
      {showLog && (
        <div className="col tl-log">
          {log.length === 0 && <p className="t-sm muted">올해 체크·사용 기록이 없습니다. (출석 코인은 출석 기록으로 계산합니다)</p>}
          {log.map((r) => (
            <div key={r.id} className="row g8">
              <span className="t-xs muted num" style={{ width: 72 }}>{fmtDot(r.date).slice(5)}</span>
              <span className="grow t-sm">{KIND_LABEL[r.kind]}{r.memo ? ` · ${r.memo}` : ""}</span>
              <strong className={`num t-sm ${r.amount < 0 ? "c-error" : "c-success"}`}>{r.amount > 0 ? "+" : ""}{r.amount}</strong>
              {can && <button type="button" className="icon-btn" aria-label="이 기록 지우기" onClick={() => { if (confirm(`${KIND_LABEL[r.kind]} ${r.amount}코인 기록을 지울까요?`)) say(removeTalent(r.id), "기록을 지웠습니다."); }}><Icon name="x" size={14} /></button>}
            </div>
          ))}
        </div>
      )}
      <p className="row g6 t-xs muted"><Icon name="lock" size={14} />달란트는 담당 교사와 관리자만 볼 수 있습니다.</p>
    </Sheet>
  );
}

/** 교사 화면: 담당 반 학생별 달란트 */
export function TalentPage() {
  const d = useData();
  const { cls } = useMyClass();
  const date = currentSunday();
  const year = +date.slice(0, 4);
  const m = +date.slice(5, 7) - 1;
  const map = useMemo(() => talentYear(d, year), [d, year]);
  const [open, setOpen] = useState<Student | null>(null);
  const list = cls ? roster(d, cls.id) : [];
  return (
    <Phone tabs={TEACHER_TABS}>
      <AppBar title="달란트" back right={<ClassPicker />} />
      <div className="mbody">
        <p className="t-sm muted">출석 1코인(자동) · 말씀 암송 2코인(한 달 2번) · 축복기도문 3코인(한 달 3번). 이름을 누르면 체크할 수 있습니다.</p>
        <div className="card list">
          <div className="row g8 tl-head t-xs muted">
            <span className="grow">학생</span><span className="tl-c">{m + 1}월</span><span className="tl-c">상반기</span><span className="tl-c">하반기</span><span className="tl-c">남은</span>
          </div>
          {list.map((s) => {
            const t = talentOf(map, s.id);
            return (
              <button key={s.id} type="button" className="row g8 tl-item" onClick={() => setOpen(s)}>
                <Avatar name={s.name} photo={s.photo} size={32} />
                <strong className="sb grow ellipsis" style={{ textAlign: "left" }}>{s.name}</strong>
                <span className="tl-c num">{t.months[m]}</span>
                <span className="tl-c num">{t.first}</span>
                <span className="tl-c num">{t.second}</span>
                <strong className="tl-c num c-primary">{t.balance}</strong>
              </button>
            );
          })}
          {list.length === 0 && <p className="empty">담당 반에 학생이 없습니다.</p>}
        </div>
      </div>
      {open && <TalentSheet student={open} date={date} onClose={() => setOpen(null)} />}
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
