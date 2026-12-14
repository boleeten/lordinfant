// 관리자: 달란트 현황 (영아부 전용). 기획: docs/달란트-기획안.md
import { useMemo, useState } from "react";
import { currentSunday, todayISO } from "../lib/date";
import { toast } from "../lib/remote";
import { attendingStudents, download, homeroomName, toCSV } from "../lib/stats";
import { classLabel, classShort, halfReset, useMe, resetTalentHalf, undoTalentReset, useData } from "../lib/store";
import { talentOf, talentYear, TALENT, type TalentYear } from "../lib/talents";
import type { Student } from "../lib/types";
import { Button, Icon, Modal, Seg } from "../ui";
import { TalentGrid } from "../mobile/Talent";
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
  const [bulk, setBulk] = useState(false);
  const me = useMe();
  const canReset = !!me && (me.roles.includes("admin") || me.roles.includes("super")); // 리셋은 관리자만 (행정팀원은 체크·수정만)
  const [view, setView] = useState<"month" | "year">("month");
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
        ["반", "이름", "담임", ...MONTHS.map((m) => `${m + 1}월`), "상반기", "하반기", "전체", "리셋", "지금 달란트", "출석 횟수", "암송 횟수", "기도문 횟수"],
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
        <Kpi label="지금 달란트" value={`${sum("balance")}`} sub={`올해 모은 ${sum("total")} · 리셋 ${sum("spent")}`} icon="coin" tone="success" />
      </div>
      <section className="panel">
        <div className="row between wrap g8">
          <div className="filters">
            <Seg value={view} options={[["month", "1년 체크표"], ["year", "연간 합계"]] as const} onChange={setView} />
            <SelectBox label="연도" value={String(year)} onChange={(v) => setYear(+v)}>{years.map((y) => <option key={y} value={y}>{y}년</option>)}</SelectBox>
            <SelectBox label="반" value={classId} onChange={setClassId}><option value="">반: 전체</option>{d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</SelectBox>
            <label className="input m" style={{ width: 180 }}><Icon name="search" size={16} /><input placeholder="학생 이름" value={q} onChange={(e) => setQ(e.target.value)} aria-label="학생 이름 검색" /></label>
          </div>
          <div className="row g8 wrap">
            {canReset && <Button variant="outline" onClick={() => setBulk(true)}><Icon name="refresh" size={16} />반기 리셋</Button>}
            <Button variant="outline" onClick={exportCsv}><Icon name="download" size={16} />Excel 다운로드</Button>
          </div>
        </div>
        <span className="t-xs muted">상반기·하반기·전체는 모은 코인만 셉니다(시상 기준). "지금" 달란트는 상반기·하반기 리셋을 하면 0이 됩니다. 칸을 누르면 바로 체크됩니다.</span>
        {view === "month" && (
          <div className="tablewrap year-wrap" ref={(el) => { if (el && !el.dataset.scrolled) { el.dataset.scrolled = "1"; el.scrollLeft = el.scrollWidth; } }}>
            <TalentGrid students={rows.map((r) => r.s)} year={year} months={Array.from({ length: year === thisYear ? +currentSunday().slice(5, 7) : 12 }, (_, i) => i + 1)} totals />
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
                <Th k="spent">리셋</Th>
                <Th k="balance">지금</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, t, c }) => {
                const cell = (m: number) => (
                  <td key={m} className="mon num" title={`출석 ${t.attend[m]} · 암송 ${t.verse[m]} · 기도문 ${t.prayer[m]}`}>{t.months[m] || <span className="muted">-</span>}</td>
                );
                return (
                  <tr key={s.id}>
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
      {bulk && <BulkReset year={year} onClose={() => setBulk(false)} />}
    </Page>
  );
}

/** 상반기·하반기 리셋: 관리자만, 부 전체 학생을 한 번에 0으로 (시상용 합계는 남는다). 잘못 눌렀으면 리셋 취소 */
function BulkReset({ year, onClose }: { year: number; onClose: () => void }) {
  const d = useData();
  const [half, setHalf] = useState<"1" | "2">(+currentSunday().slice(5, 7) <= 6 && year === +todayISO().slice(0, 4) ? "1" : "2");
  const h = +half as 1 | 2;
  const name = h === 1 ? "상반기" : "하반기";
  const all = d.students;
  const done = all.filter((s) => halfReset(s.id, year, h) > 0).length;
  const run = (undo: boolean) => {
    if (!confirm(undo ? `${year}년 ${name} 리셋을 모두 취소할까요?` : `전체 학생의 ${year}년 ${name} 달란트를 0으로 리셋할까요?\n(시상용 ${name} 합계는 그대로 남습니다)`)) return;
    const errors = all.map((s) => (undo ? undoTalentReset(s.id, year, h) : resetTalentHalf(s.id, year, h))).filter(Boolean);
    if (errors.length) toast(`일부 실패: ${[...new Set(errors)].join(", ")}`, "error");
    else toast(undo ? `${year}년 ${name} 리셋을 취소했습니다.` : `${year}년 ${name} 달란트를 리셋했습니다.`);
    onClose();
  };
  return (
    <Modal
      title="달란트 리셋"
      onClose={onClose}
      footer={
        <>
          {done > 0 ? <Button variant="outline" onClick={() => run(true)}>{name} 리셋 취소</Button> : <Button variant="outline" onClick={onClose}>닫기</Button>}
          <Button className="grow" disabled={!all.length} onClick={() => run(false)}>전체 {name} 리셋</Button>
        </>
      }
    >
      <div className="col g12">
        <Seg value={half} options={[["1", "상반기 리셋"], ["2", "하반기 리셋"]] as const} onChange={setHalf} />
        <p className="t-sm">전체 학생의 {year}년 {name} 달란트를 0으로 만듭니다. 상반기·하반기·전체(시상 기준) 합계는 그대로 남고, "지금" 달란트만 0이 됩니다.</p>
        {done > 0 && <p className="t-sm c-primary">이미 {done}명이 {name} 리셋되어 있습니다. 다시 누르면 그 뒤에 모은 코인만 더 리셋합니다.</p>}
      </div>
    </Modal>
  );
}
