// 달란트 (영아부 전용). 기획: docs/달란트-기획안.md
import { useMemo, useState } from "react";
import { currentSunday, fmtDot, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { roster } from "../lib/stats";
import { addTalent, canTalent, removeTalent, spendTalent, undoTalent, useData } from "../lib/store";
import { KIND_LABEL, monthCount, TALENT, talentHistory, talentOf, talentYear, type EarnKind } from "../lib/talents";
import type { Student } from "../lib/types";
import { Avatar, Button, Icon, Sheet } from "../ui";
import { AppBar, ClassPicker, Phone, TEACHER_TABS, useMyClass } from "./Shell";

const say = (e: string | null, ok?: string) => (e ? toast(e, "error") : ok && toast(ok));

/** 학생 한 명의 달란트 레이어. date: 체크할 주일 (그 달 기준으로 센다) */
export function TalentSheet({ student, date, onClose }: { student: Student; date: string; onClose: () => void }) {
  const d = useData();
  const year = +date.slice(0, 4);
  const month = date.slice(0, 7);
  const m = +date.slice(5, 7) - 1;
  const t = talentOf(useMemo(() => talentYear(d, year), [d, year]), student.id);
  const can = canTalent(student.id);
  const [spending, setSpending] = useState(false);
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [showLog, setShowLog] = useState(false);
  const log = talentHistory(d, student.id, year);
  const half = m < 6 ? "상반기" : "하반기";

  const Stepper = ({ kind }: { kind: EarnKind }) => {
    const n = monthCount(d, student.id, kind, month);
    const rule = TALENT[kind];
    return (
      <div className="tl-row">
        <span className="sb grow">{rule.label}</span>
        <button type="button" className="tl-btn" aria-label={`${rule.label} 한 번 취소`} disabled={!can || n === 0} onClick={() => say(undoTalent(student.id, kind, month))}><Icon name="minus" size={16} stroke={2.4} /></button>
        <strong className="tl-n num">{n}<span className="t-xs muted"> /{rule.max}</span></strong>
        <button type="button" className="tl-btn" aria-label={`${rule.label} 체크`} disabled={!can || n >= rule.max} onClick={() => say(addTalent(student.id, kind, date))}><Icon name="plus" size={16} stroke={2.4} /></button>
        <span className="tl-coin num">{n * rule.coin}코인</span>
      </div>
    );
  };

  return (
    <Sheet onClose={onClose}>
      <div className="row g12">
        <Avatar name={student.name} photo={student.photo} />
        <div className="col g2 grow">
          <strong className="t-lg b">{student.name} 달란트</strong>
          <span className="muted">{+date.slice(5, 7)}월 · {fmtDot(date)} 주일 기준</span>
        </div>
      </div>
      <div className="card col" style={{ padding: "4px 14px" }}>
        <div className="tl-row">
          <span className="sb grow">출석</span>
          <span className="t-xs muted">출석체크하면 자동</span>
          <strong className="tl-n num">{t.attend[m]}<span className="t-xs muted">회</span></strong>
          <span className="tl-coin num">{t.attend[m] * TALENT.attend}코인</span>
        </div>
        <Stepper kind="verse" />
        <Stepper kind="prayer" />
      </div>
      <div className="col g6 tl-sum">
        <div className="row between"><span>이번 달 모은 코인</span><strong className="num">{t.months[m]}</strong></div>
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
      <p className="row g6 t-xs muted"><Icon name="lock" size={14} />달란트는 담당 교사와 관리자만 볼 수 있습니다. 누르면 바로 저장됩니다.</p>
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
