// 관리자: 달란트 현황 (영아부 전용). 기획: docs/달란트-기획안.md
import { useMemo, useState } from "react";
import { currentSunday, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { attendingStudents, download, homeroomName, toCSV } from "../lib/stats";
import { classLabel, classShort, spendTalentMany, useData } from "../lib/store";
import { talentOf, talentYear, TALENT, type TalentYear } from "../lib/talents";
import type { Student } from "../lib/types";
import { Button, Icon, Modal, Seg } from "../ui";
import { TalentCells, TalentHead, TalentSheet } from "../mobile/Talent";
import { sundaysOfMonth } from "../lib/date";
import { Page } from "./AdminApp";
import { classOf, Kpi, SelectBox } from "./Manage";

type SortKey = "name" | "first" | "second" | "total" | "spent" | "balance";
const MONTHS = Array.from({ length: 12 }, (_, i) => i);

export function Talents() {
  const d = useData();
  const thisYear = +todayISO().slice(0, 4);
  const years = useMemo(() => {
    const ys = new Set<number>([thisYear]);
    for (const t of d.talents ?? []) ys.add(+t.date.slice(0, 4));
    for (const k of Object.keys(d.studentMarks)) ys.add(+k.slice(0, 4));
    return [...ys].sort((a, b) => b - a);
  }, [d, thisYear]);
  const [year, setYear] = useState(thisYear);
  const [classId, setClassId] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("name");
  const [open, setOpen] = useState<Student | null>(null);
  const [bulk, setBulk] = useState(false);
  const [view, setView] = useState<"month" | "year">("month");
  const [mon, setMon] = useState(+currentSunday().slice(5, 7));
  const monthKey = `${year}-${String(mon).padStart(2, "0")}`;
  const monSundays = sundaysOfMonth(year, mon).filter((x) => x <= currentSunday());
  const map = useMemo(() => talentYear(d, year), [d, year]);

  const rows = attendingStudents(d)
    .filter((s) => (!classId || s.classId === classId) && (!q.trim() || s.name.includes(q.trim())))
    .map((s) => ({ s, t: talentOf(map, s.id), c: classOf(d, s) }))
    .sort((a, b) => (sort === "name" ? a.s.classId.localeCompare(b.s.classId) || a.s.name.localeCompare(b.s.name, "ko") : (b.t[sort] as number) - (a.t[sort] as number) || a.s.name.localeCompare(b.s.name, "ko")));
  const sum = (k: keyof TalentYear) => rows.reduce((a, r) => a + (r.t[k] as number), 0);
  const top = (k: "first" | "second") => [...rows].sort((a, b) => b.t[k] - a.t[k])[0];

  const exportCsv = () =>
    download(
      `달란트_현황_${year}년.csv`,
      toCSV([
        ["반", "이름", "담임", ...MONTHS.map((m) => `${m + 1}월`), "상반기", "하반기", "전체", "쓴 코인", "남은 코인", "출석 횟수", "암송 횟수", "기도문 횟수"],
        ...rows.map(({ s, t, c }) => [c ? classShort(c) : "", s.name, homeroomName(d, s.classId), ...t.months, t.first, t.second, t.total, t.spent, t.balance, t.attend.reduce((a, b) => a + b, 0), t.verse.reduce((a, b) => a + b, 0), t.prayer.reduce((a, b) => a + b, 0)]),
      ]),
    );

  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th className="c" style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => setSort(k)} aria-sort={sort === k ? "descending" : "none"}>{children}{sort === k ? " ▼" : ""}</th>
  );
  const firstTop = top("first");
  const secondTop = top("second");

  return (
    <Page title="달란트 현황" sub={`출석 ${TALENT.attend}코인 · 말씀 암송 ${TALENT.verse.coin}코인(한 달 ${TALENT.verse.max}번) · 축복기도문 ${TALENT.prayer.coin}코인(한 달 ${TALENT.prayer.max}번)`}>
      <div className="grid kpis-3">
        <Kpi label="상반기 모은 코인" value={`${sum("first")}`} sub={firstTop && firstTop.t.first ? `최고 ${firstTop.s.name} ${firstTop.t.first}코인` : "기록 없음"} icon="coin" tone="warm" />
        <Kpi label="하반기 모은 코인" value={`${sum("second")}`} sub={secondTop && secondTop.t.second ? `최고 ${secondTop.s.name} ${secondTop.t.second}코인` : "기록 없음"} icon="coin" tone="warm" />
        <Kpi label="남은 코인" value={`${sum("balance")}`} sub={`올해 모은 ${sum("total")} · 쓴 ${sum("spent")}`} icon="coin" tone="success" />
      </div>
      <section className="panel">
        <div className="row between wrap g8">
          <div className="filters">
            <Seg value={view} options={[["month", "월별 체크표"], ["year", "연간 합계"]] as const} onChange={setView} />
            <SelectBox label="연도" value={String(year)} onChange={(v) => setYear(+v)}>{years.map((y) => <option key={y} value={y}>{y}년</option>)}</SelectBox>
            {view === "month" && <SelectBox label="월" value={String(mon)} onChange={(v) => setMon(+v)}>{MONTHS.map((m) => <option key={m} value={m + 1}>{m + 1}월</option>)}</SelectBox>}
            <SelectBox label="반" value={classId} onChange={setClassId}><option value="">반: 전체</option>{d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</SelectBox>
            <label className="input m" style={{ width: 180 }}><Icon name="search" size={16} /><input placeholder="학생 이름" value={q} onChange={(e) => setQ(e.target.value)} aria-label="학생 이름 검색" /></label>
          </div>
          <div className="row g8 wrap">
            <Button variant="outline" onClick={() => setBulk(true)}><Icon name="minus" size={16} />일괄 차감</Button>
            <Button variant="outline" onClick={exportCsv}><Icon name="download" size={16} />Excel 다운로드</Button>
          </div>
        </div>
        <span className="t-xs muted">상반기·하반기·전체는 모은 코인만 셉니다(시상 기준). 남은 코인은 해마다 0에서 시작합니다. 머리글을 누르면 많은 순으로 정렬되고, 학생 줄을 누르면 체크·사용·내역을 고칠 수 있습니다.</span>
        {view === "month" && (
          <div className="tablewrap year-wrap">
            <table className="tbl year-grid tl-grid tc-tbl">
              <thead>
                <tr>
                  <th className="stick s1" style={{ cursor: "pointer" }} onClick={() => setSort("name")}>학생 · 반</th>
                  <TalentHead sundays={monSundays} />
                  <th className="tc-h tc-sep">{mon}월 코인</th>
                  <th className="tc-h">남은 코인</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, t, c }) => (
                  <tr key={s.id}>
                    <td className="stick s1" style={{ cursor: "pointer" }} onClick={() => setOpen(s)}><span className="col g2"><strong className="sb ellipsis">{s.name}</strong><span className="t-xs muted ellipsis">{c ? classShort(c) : "반 미배정"}</span></span></td>
                    <TalentCells student={s} month={monthKey} sundays={monSundays} />
                    <td className="tc tc-sep num sb">{t.months[mon - 1]}</td>
                    <td className="tc num sb c-primary">{t.balance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="empty">조건에 맞는 학생이 없습니다.</p>}
          </div>
        )}
        {view === "year" && (
        <div className="tablewrap year-wrap">
          <table className="tbl year-grid tl-grid">
            <thead>
              <tr>
                <th className="stick s1" style={{ cursor: "pointer" }} onClick={() => setSort("name")}>학생 · 반{sort === "name" ? " ▼" : ""}</th>
                {MONTHS.slice(0, 6).map((m) => <th key={m} className="mon">{m + 1}월</th>)}
                <Th k="first">상반기</Th>
                {MONTHS.slice(6).map((m) => <th key={m} className="mon">{m + 1}월</th>)}
                <Th k="second">하반기</Th>
                <Th k="total">전체</Th>
                <Th k="spent">쓴 코인</Th>
                <Th k="balance">남은 코인</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, t, c }) => {
                const cell = (m: number) => (
                  <td key={m} className="mon num" title={`출석 ${t.attend[m]} · 암송 ${t.verse[m]} · 기도문 ${t.prayer[m]}`}>{t.months[m] || <span className="muted">-</span>}</td>
                );
                return (
                  <tr key={s.id} onClick={() => setOpen(s)} style={{ cursor: "pointer" }}>
                    <td className="stick s1"><span className="col g2"><strong className="sb ellipsis">{s.name}</strong><span className="t-xs muted ellipsis">{c ? classShort(c) : "반 미배정"}</span></span></td>
                    {MONTHS.slice(0, 6).map(cell)}
                    <td className="mon num sum">{t.first}</td>
                    {MONTHS.slice(6).map(cell)}
                    <td className="mon num sum">{t.second}</td>
                    <td className="mon num sum">{t.total}</td>
                    <td className="mon num c-error">{t.spent ? `-${t.spent}` : "-"}</td>
                    <td className="mon num sum c-primary">{t.balance}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="empty">조건에 맞는 학생이 없습니다.</p>}
        </div>
        )}
      </section>
      {open && <TalentSheet student={open} date={year === thisYear ? currentSunday() : `${year}-12-31`} onClose={() => setOpen(null)} />}
      {bulk && <BulkSpend year={year} onClose={() => setBulk(false)} />}
    </Page>
  );
}

/** 달란트 시장 날: 반 하나를 골라 학생별 쓴 코인을 한 번에 넣는다 */
function BulkSpend({ year, onClose }: { year: number; onClose: () => void }) {
  const d = useData();
  const [classId, setClassId] = useState(d.classes[0]?.id ?? "");
  const [memo, setMemo] = useState(`${+todayISO().slice(5, 7)}월 달란트 시장`);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const map = useMemo(() => talentYear(d, year), [d, year]);
  const list = attendingStudents(d).filter((s) => s.classId === classId).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const items = list.map((s) => ({ studentId: s.id, amount: Number(amounts[s.id] || 0) })).filter((x) => x.amount > 0);
  const over = list.filter((s) => Number(amounts[s.id] || 0) > talentOf(map, s.id).balance);
  const date = year === +todayISO().slice(0, 4) ? todayISO() : `${year}-12-31`;
  return (
    <Modal
      title="달란트 일괄 차감"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>취소</Button>
          <Button
            className="grow"
            disabled={!items.length || over.length > 0}
            onClick={() => {
              const errors = spendTalentMany(items, memo, date);
              if (errors.length) toast(`일부 실패: ${errors.join(", ")}`, "error");
              else toast(`${items.length}명 사용 처리했습니다.`);
              onClose();
            }}
          >
            {items.length}명 사용 처리
          </Button>
        </>
      }
    >
      <div className="col g12">
        <div className="row g8 wrap">
          <SelectBox label="반" value={classId} onChange={(v) => { setClassId(v); setAmounts({}); }}>{d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</SelectBox>
          <label className="input m grow"><input value={memo} maxLength={40} onChange={(e) => setMemo(e.target.value)} aria-label="메모" placeholder="메모" /></label>
        </div>
        <div className="col" style={{ maxHeight: 360, overflow: "auto" }}>
          {list.map((s) => {
            const left = talentOf(map, s.id).balance;
            const v = amounts[s.id] ?? "";
            return (
              <div key={s.id} className="row g8" style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                <strong className="sb grow">{s.name}</strong>
                <span className="t-xs muted">남은 {left}</span>
                <button type="button" className="link" onClick={() => setAmounts({ ...amounts, [s.id]: String(left) })}>전부</button>
                <label className={`input m`} style={{ width: 90, boxShadow: Number(v) > left ? "inset 0 0 0 1.5px var(--error)" : undefined }}>
                  <input inputMode="numeric" placeholder="0" value={v} onChange={(e) => setAmounts({ ...amounts, [s.id]: e.target.value.replace(/\D/g, "") })} aria-label={`${s.name} 쓴 코인`} />
                </label>
              </div>
            );
          })}
          {list.length === 0 && <p className="empty">이 반에 학생이 없습니다.</p>}
        </div>
        {over.length > 0 && <span className="t-xs c-error">남은 코인보다 많이 적은 학생: {over.map((s) => s.name).join(", ")}</span>}
      </div>
    </Modal>
  );
}
