import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { GROUPS } from "../config/dept";
import { fmtDot } from "../lib/date";
import { toast } from "../lib/remote";
import { attendingStudents, classSummary, homeroomName, roster, studentsSummary, teacherSummary } from "../lib/stats";
import { classLabel, classShort, saveSession, setStudentMark, useData } from "../lib/store";
import type { ClassRoom, Data } from "../lib/types";
import { Allergy, Badge, Button, Icon, Note, PhotoAvatar, Seg, Toggle } from "../ui";
import { Page, useAdminDate } from "./AdminApp";

const inGroup = (d: Data, g: 1 | 2) => attendingStudents(d).filter((s) => d.classes.find((c) => c.id === s.classId)?.group === g);

/** 간식 준비용 인원: 지금까지 출석한 학생(새친구 포함)과 교사, 출석한 알레르기 학생 */
export function SnackCount({ g, link }: { g: 1 | 2; link?: boolean }) {
  const d = useData();
  const { date } = useAdminDate();
  const list = inGroup(d, g);
  const sum = studentsSummary(d, date, list);
  const t = teacherSummary(d, date, g);
  const allergic = list.filter((s) => s.allergy && d.studentMarks[`${date}|${s.id}`] === "P");
  return (
    <section className="panel">
      <div className="row between"><h2>{g}부 간식 인원</h2>{link ? <Link to={`/admin/check?g=${g}`} className="btn outline s">빠른 출석체크</Link> : <Badge tone={sum.u ? "warning" : "success"}>{sum.u ? `미확인 ${sum.u}명` : "모두 확인"}</Badge>}</div>
      <div className="row g24 wrap">
        <div className="col g2"><span className="t-xs muted">출석 학생</span><strong className="t-3xl b num">{sum.p}명</strong></div>
        <div className="col g2"><span className="t-xs muted">출석 교사</span><strong className="t-3xl b num">{t.p}명</strong></div>
      </div>
      {sum.u > 0 && <span className="t-sm muted">아직 확인하지 않은 학생이 모두 오면 {sum.p + sum.u}명입니다.</span>}
      {allergic.length > 0 && (
        <details className="allergy-list">
          <summary className="t-sm sb">출석한 알레르기 학생 {allergic.length}명</summary>
          {allergic.map((s) => <span key={s.id} className="row g8 wrap t-sm"><span>{classShort(d.classes.find((c) => c.id === s.classId)!)} {s.name}</span><Allergy text={s.allergy} /></span>)}
        </details>
      )}
    </section>
  );
}

/** 행정팀이 반 교사 대신 여러 반을 이어서 출석체크하는 화면 (휴대폰에서도 쓴다) */
export function QuickCheck() {
  const d = useData();
  const { date } = useAdminDate();
  const [g, setG] = useState<"1" | "2">(() => (new URLSearchParams(window.location.search).get("g") === "2" ? "2" : "1"));
  const [picked, setPicked] = useState<string | null>(null);
  const top = useRef<HTMLElement>(null);
  const group = Number(g) as 1 | 2;
  const classes = d.classes.filter((c) => c.group === group);
  const isDone = (c: ClassRoom) => !!d.sessions[`${date}|class:${c.id}`]?.completed;
  const cls = classes.find((c) => c.id === picked) ?? classes.find((c) => !isDone(c)) ?? classes[0];
  const list = cls ? roster(d, cls.id) : [];
  const sum = cls ? classSummary(d, date, cls.id) : null;
  const left = classes.filter((c) => !isDone(c)).length;
  const finish = () => {
    if (!cls || !sum) return;
    if (sum.u > 0 && !window.confirm(`아직 확인하지 않은 학생이 ${sum.u}명 있습니다. 이대로 완료할까요?`)) return;
    saveSession(date, `class:${cls.id}`, true);
    // 다음 미완료 반으로: 지금 반 뒤에서 먼저 찾고, 없으면 앞에서 찾는다
    const i = classes.indexOf(cls);
    const next = [...classes.slice(i + 1), ...classes.slice(0, i)].find((c) => !isDone(c));
    toast(next ? `${classLabel(cls)} 완료. 다음은 ${classShort(next)}입니다.` : `${g}부 모든 반의 출석체크를 마쳤습니다.`);
    setPicked(next?.id ?? cls.id);
    top.current?.scrollIntoView({ block: "start" });
  };
  return (
    <Page title="빠른 출석체크" sub="반 교사 대신 여러 반을 이어서 체크하고 간식 인원을 확인합니다">
      <div className="row between wrap g12">
        <span className="grp-seg"><Seg value={g} options={GROUPS.map((x) => [String(x) as "1" | "2", `${x}부`] as const)} onChange={(v) => { setG(v); setPicked(null); }} /></span>
        <span className="muted sb">{fmtDot(date)} · {left ? `미완료 ${left}개 반` : "모든 반 완료"}</span>
      </div>
      <SnackCount g={group} />
      <section className="panel" ref={top} style={{ scrollMarginTop: 130 }}>
        {!cls || !sum ? <p className="empty">{g}부에 만들어진 반이 없습니다.</p> : (
          <>
            <div className="qc-classes" role="group" aria-label="반 선택">
              {classes.map((c) => {
                const s = classSummary(d, date, c.id);
                return (
                  <button key={c.id} type="button" className={`qc-class ${c.id === cls.id ? "on" : ""} ${s.completed ? "done" : ""}`} aria-pressed={c.id === cls.id} onClick={(e) => { setPicked(c.id); e.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }}>
                    <strong className="sb">{classShort(c)}</strong>
                    <span className="qc-stat"><b className="qc-num">{s.p}</b><span className="t-xs muted">{s.completed ? "완료" : s.u === s.total ? "입력 전" : `미확인 ${s.u}`}</span></span>
                  </button>
                );
              })}
            </div>
            <div className="row between wrap g8">
              <div className="col g2"><h2>{classLabel(cls)}</h2><span className="t-xs muted">담임 {homeroomName(d, cls.id)} · 전체 {sum.total} · 출석 {sum.p} · 결석 {sum.a} · 미확인 {sum.u}</span></div>
              <Button variant="secondary" size="s" disabled={!sum.u} onClick={() => list.filter((s) => !d.studentMarks[`${date}|${s.id}`]).forEach((s) => setStudentMark(date, s.id, "P"))}><Icon name="check" size={14} />미확인 {sum.u}명 모두 출석</Button>
            </div>
            <div className="qc-list">
              {list.map((s) => (
                <div key={s.id} className="qc-row">
                  <PhotoAvatar name={s.name} photo={s.photo} size={40} />
                  <div className="col g4 grow" style={{ minWidth: 0 }}><strong className="sb">{s.name}</strong><Allergy text={s.allergy} /></div>
                  <Toggle fixed value={d.studentMarks[`${date}|${s.id}`]} onChange={(m) => setStudentMark(date, s.id, m)} />
                </div>
              ))}
            </div>
            {!list.length && <p className="empty">이 반에 등록된 학생이 없습니다.</p>}
            <div className="qc-foot"><Button size="l" block onClick={finish}>{sum.completed ? "완료된 반 · 다음 반으로" : `${classShort(cls)} 출석 완료`}</Button></div>
          </>
        )}
      </section>
      <Note>누르는 즉시 저장되고 반 교사 화면에도 보입니다. 누가 체크했는지는 변경 이력에 남습니다. 완료한 반의 교사에게는 오후 6시 미제출 알림이 가지 않습니다.</Note>
    </Page>
  );
}
