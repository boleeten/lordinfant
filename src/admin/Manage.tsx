import { formatPhone, PARENT_REQUIRED } from "../lib/phone";
import { classShort as deptClassShort, GRADES, GROUPS, GROUPS_TEXT, NOTIFY_TIME, gradeName, gradeShortName, parseClassText, parseGrade } from "../config/dept";
import { lastPastorReply, threadText } from "../lib/notes";
import { Children, Fragment, isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { currentSunday, todayISO, fmtBirth, parseBirth, fmtDot, fmtMD, fmtRelDay, fmtStamp, fmtTime12, nextBirthday, parseTeacherBirth } from "../lib/date";
import { toast } from "../lib/remote";
import { activeStudents, monthBirthdays, monthTeacherBirthdays, newFriendsReady, NEW_FRIEND_WEEKS, classSummary, consecutiveAbsences, download, groupTeachers, homeroomName, parseCSV, pctText, personRate, roster, studentsSummary, teacherDuty, teacherSummary, toCSV, yearSundays, type Summary } from "../lib/stats";
import { deleteStudent, deleteStudents, graduateStudents, statusForClass, longClassId, longGroupOf, longLabel, accountClasses, accountRecords, addClass, assignmentViolations, otherClass, canDeleteAccounts, deleteAccount, deleteClass, canManageAccount, getData, canResetPassword, classByName, classCount, classDefaultName, CLASS_NAME_MAX, renameClass, classLabel, classShort, moveStudents, resetPassword, sendStudentReminders, setAssignment, setUserActive, upsertStudent, upsertUser, useData, useMe , addTeam, removeTeam, teamNames } from "../lib/store";
import { attendsClass, isStaffOnly, type ClassRoom, type Data, type Gender, type Role, type Student, type StudentStatus, type User } from "../lib/types";
import { Allergy, Avatar, Badge, Button, Icon, MarkDot, Modal, Note, PhotoAvatar, Progress, Seg } from "../ui";
import { Page, useAdminDate } from "./AdminApp";

// ───────── 공용 조각 ─────────
export function Kpi({ label, value, sub, icon, tone, className }: { label: string; value: ReactNode; sub: string; icon: string; tone?: "success" | "error" | "warm"; className?: string }) {
  return (
    <div className={`kpi ${className ?? ""}`}>
      <div className="row between">
        <span className="muted">{label}</span>
        <span className={`ico ${tone ?? ""}`}><Icon name={icon} size={18} /></span>
      </div>
      <strong>{value}</strong>
      <span className="t-xs muted">{sub}</span>
    </div>
  );
}

export function GroupBar({ title, sum, provisional }: { title: string; sum: Summary; provisional: boolean }) {
  const w = (n: number) => `${sum.total ? (n / sum.total) * 100 : 0}%`;
  return (
    <div className="col g8">
      <div className="row between">
        <strong className="b">{title}</strong>
        <span className="row g6"><span className="muted num">(출석 {sum.p} / {sum.total}명)</span><strong className="sb">출석률 {pctText(sum.rate)}</strong></span>
      </div>
      <div className="stack">
        <i style={{ width: w(sum.p), background: "var(--success)" }} />
        <i style={{ width: w(sum.a), background: "var(--error)" }} />
      </div>
      <div className="legend">
        <span><i style={{ background: "var(--success)" }} />출석 {sum.p}</span>
        <span><i style={{ background: "var(--error)" }} />결석 {sum.a}</span>
        <span><i style={{ background: "var(--track)" }} />미확인 {sum.u}</span>
      </div>
    </div>
  );
}

/** 새친구 상태 학생 (재적 인원에는 넣지 않고 출석현황에서 따로 보여준다). g를 주면 그 부만 */
export const newFriendStudents = (d: Data, g?: 1 | 2) =>
  d.students.filter((s) => s.status === "새친구" && (!g || d.classes.find((c) => c.id === s.classId)?.group === g));

/** 부장교사는 자기 부만, 그 밖의 관리자는 1·2부 모두 */
function useMyGroups(): readonly (1 | 2)[] {
  const me = useMe();
  return me?.roles.includes("head") && me.group ? GROUPS.filter((g) => g === me.group) : GROUPS;
}

export const groupStudents = (d: Data, g: 1 | 2) => {
  const ids = new Set(d.classes.filter((c) => c.group === g).map((c) => c.id));
  return activeStudents(d).filter((s) => ids.has(s.classId));
};
export const incompleteClasses = (d: Data, date: string, g?: 1 | 2) => d.classes.filter((c) => (!g || c.group === g) && !d.sessions[`${date}|class:${c.id}`]?.completed);
export const classOf = (d: Data, s: Student) => d.classes.find((c) => c.id === s.classId);
/** 필터 선택 상자: 높이 40, 테두리, 오른쪽 꺾쇠(14px) */
/** 필터 선택 상자: 높이 40, 테두리, 오른쪽 꺾쇠(14px). 폭은 선택된 글자에 맞춘다(디자인의 hug). */
type SelOpt = { value: string; text: string };
const optText = (n: ReactNode): string => Children.toArray(n).map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? optText(c.props.children) : "")).join("");
/**
 * 필터·폼 선택 상자. 기본 <select> 목록은 모바일에서 화면 전체를 덮고 높이를 정할 수 없어서,
 * 버튼 + 높이 제한(최대 280px)·스크롤 되는 목록으로 직접 그린다. 사용법은 <select> 와 같다(<option> 자식).
 */
function SelectBox({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string }) {
  const opts: SelOpt[] = Children.toArray(children).filter(isValidElement).map((c) => {
    const p = (c as ReactElement<{ value?: string | number; children?: ReactNode }>).props;
    const text = optText(p.children);
    return { value: p.value === undefined ? text : String(p.value), text };
  });
  const cur = opts.find((o) => o.value === value) ?? opts[0];
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const place = () => {
    const r = btn.current!.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 180), window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom - 12;
    const maxHeight = Math.min(280, Math.max(below, r.top - 12));
    setPos(below >= Math.min(200, maxHeight) || below >= r.top ? { top: r.bottom + 4, left, width, maxHeight } : { bottom: window.innerHeight - r.top + 4, left, width, maxHeight });
  };
  useLayoutEffect(() => {
    if (!open) return;
    pop.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    pop.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  const pick = (v: string) => {
    setOpen(false);
    btn.current?.focus();
    if (v !== value) onChange(v);
  };
  const keys = (e: React.KeyboardEvent) => {
    const items = [...(pop.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(0, i - 1)]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
  };
  return (
    <>
      <button ref={btn} type="button" className="selbox" aria-haspopup="listbox" aria-expanded={open} aria-label={cur?.text.startsWith(label) ? cur.text : `${label}: ${cur?.text ?? ""}`}
        onClick={() => { if (!open) place(); setOpen(!open); }}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) { e.preventDefault(); place(); setOpen(true); } }}>
        <span className="selbox-text">{cur?.text}</span>
        <Icon name="down" size={14} />
      </button>
      {open && createPortal(
        <div ref={pop} className="sel-pop" role="listbox" aria-label={label} style={pos} onKeyDown={keys}>
          {opts.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={o.value === value ? "on" : ""} onClick={() => pick(o.value)}>
              {o.text}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
export { SelectBox };

// ───────── A01 통합 대시보드 ─────────
/** 대시보드: 이번 달 생일 (등록·장결자 학생과 교사, 날짜순) */
function BirthdayPanel() {
  const d = useData();
  const today = todayISO();
  const m = +today.slice(5, 7);
  const myGroups = useMyGroups();
  const myClassIds = new Set(d.classes.filter((c) => myGroups.includes(c.group)).map((c) => c.id));
  const all = myGroups.length === GROUPS.length;
  const list = monthBirthdays(d.students.filter((s) => (attendsClass(s.status) || s.status === "장결자") && (all || myClassIds.has(s.classId))), m, today);
  const teachers = monthTeacherBirthdays(d, today).filter(({ u }) => all || !u.group || myGroups.includes(u.group));
  const items = [...teachers.map((t) => ({ t, s: null, day: t.day, isToday: t.isToday })), ...list.map((x) => ({ t: null, ...x }))].sort((a, b) => a.day - b.day);
  const [detail, setDetail] = useState<Student | null>(null);
  return (
    <section className="panel">
      <div className="row between">
        <h2>이번 달 생일 <span className="muted sb t-base" style={{ display: "inline-block" }}>{m}월 · 학생 {list.length}명 · 교사 {teachers.length}명</span></h2>
        <Link to="/admin/students?birth=this" className="btn outline s">학생 관리에서 보기</Link>
      </div>
      {items.length === 0 ? (
        <p className="muted">이번 달 생일인 학생·교사가 없습니다.</p>
      ) : (
        <div className="bday-wrap"><div className="bday-grid">
          {items.map(({ t, s, day, isToday }) => {
            const isTeacher = !!t && (t.u.roles.includes("teacher") || t.u.roles.includes("head"));
            if (!s)
              return (
                <div key={t.u.id} className={`bday-item static ${isToday ? "today" : ""}`}>
                  <span className="bday-day num">{m}.{day}</span>
                  <Avatar name={t.u.name} size={32} />
                  <span className="col g2 grow" style={{ minWidth: 0 }}>
                    <strong className="sb ellipsis">{t.u.name}</strong>
                    <span className="t-xs muted ellipsis">{t.note || (isTeacher ? teacherDuty(d, t.u, false) : t.u.title || "관리자")}</span>
                  </span>
                  <Badge tone="info">{isTeacher ? "교사" : "관리자"}</Badge>
                  {isToday && <Badge tone="error">오늘</Badge>}
                </div>
              );
            const c = classOf(d, s);
            return (
              <button key={s.id} type="button" className={`bday-item ${isToday ? "today" : ""}`} onClick={() => setDetail(s)}>
                <span className="bday-day num">{m}.{day}</span>
                <PhotoAvatar name={s.name} photo={s.photo} size={32} />
                <span className="col g2 grow" style={{ minWidth: 0, textAlign: "left" }}>
                  <strong className="sb ellipsis">{s.name}</strong>
                  <span className="t-xs muted ellipsis">{c ? classLabel(c) : "반 미배정"}</span>
                </span>
                {isToday && <Badge tone="error">오늘</Badge>}
              </button>
            );
          })}
        </div></div>
      )}
      {detail && <StudentDetailModal student={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}

/** 새친구반에서 3주 연속 출석한 학생이 있으면 반 배정 안내 */
function NewFriendAlert() {
  const d = useData();
  const myGroups = useMyGroups();
  const ready = newFriendsReady(d).filter(({ s }) => { const g = classOf(d, s)?.group; return !g || myGroups.includes(g); });
  if (!ready.length) return null;
  return (
    <div className="nf-alert">
      <Icon name="users" size={20} />
      <div className="col g4 grow">
        <strong className="sb">새친구반 반 배정 대상 {ready.length}명</strong>
        <span className="t-sm">{ready.map(({ s }) => `${s.name}(${classOf(d, s)?.group}부)`).join(", ")} — {NEW_FRIEND_WEEKS}주 연속 출석했습니다. 나이에 맞는 반으로 배정해 주세요. 단순 방문이면 학생 수정에서 '단순 방문'으로 표시하면 목록에서 빠집니다.</span>
      </div>
      <Link to="/admin/students?ready=1" className="btn primary m">반 배정하기</Link>
    </div>
  );
}

export function Dashboard() {
  const d = useData();
  const { date } = useAdminDate();
  const myGroups = useMyGroups();
  const myClassIds = new Set(d.classes.filter((c) => myGroups.includes(c.group)).map((c) => c.id));
  const students = activeStudents(d).filter((s) => myGroups.length === GROUPS.length || myClassIds.has(s.classId));
  const staff = d.users.filter((u) => u.roles.includes("teacher") && u.group !== null && myGroups.includes(u.group));
  const staffIds = new Set(staff.map((u) => u.id));
  const pending = incompleteClasses(d, date).filter((c) => myGroups.includes(c.group));
  const dates = yearSundays(d).filter((x) => x <= date).slice(-6);
  const logs = d.notifLogs.filter((l) => l.at.slice(0, 10) >= date && (myGroups.length === GROUPS.length || staffIds.has(l.userId)));
  const noPush = staff.filter((u) => !u.pushAllowed && u.active);
  // 부장교사는 자기 부의 학생·교사 출석현황만 본다
  return (
    <Page title="통합 대시보드" sub={`${d.settings.year}학년도 · ${fmtDot(date)} 주일 기준`}>
      <NewFriendAlert />
      <div className="grid cols-2">
        <section className="panel">
          <div className="row between"><h2>학생 출석현황</h2><Badge tone="success">실시간</Badge></div>
          {myGroups.map((g) => (
            <Fragment key={g}>
              <GroupBar title={`${g}부`} sum={studentsSummary(d, date, groupStudents(d, g))} provisional={false} />
              {newFriendStudents(d, g).length > 0 && <GroupBar title={`${g}부 새친구`} sum={studentsSummary(d, date, newFriendStudents(d, g))} provisional={false} />}
            </Fragment>
          ))}
        </section>
        <section className="panel">
          <div className="row between"><h2>교사 출석현황</h2><Badge tone="success">실시간</Badge></div>
          {myGroups.map((g) => <GroupBar key={g} title={`${g}부`} sum={teacherSummary(d, date, g)} provisional={false} />)}
        </section>
      </div>
      <div className="grid split">
        <section className="panel">
          <div className="row between">
            <h2>학생 출석 미완료 반</h2>
            <Button variant="secondary" size="s" disabled={!pending.length} onClick={() => toast(`${pending.reduce((n, c) => n + sendStudentReminders(date, c.id), 0)}명의 담임 교사에게 알림을 보냈습니다.`)}>전체 알림 재발송</Button>
          </div>
          <div className="tablewrap">
            <table className="tbl">
              <thead><tr><th>반</th><th>담임</th><th>미확인</th><th>마지막 입력</th><th /></tr></thead>
              <tbody>
                {pending.map((c) => {
                  const s = d.sessions[`${date}|class:${c.id}`];
                  return (
                    <tr key={c.id}>
                      <td className="sb">{classLabel(c)}</td>
                      <td>{homeroomName(d, c.id)}</td>
                      <td className="c-error sb">{classSummary(d, date, c.id).u}명</td>
                      <td className="muted">{s ? `임시저장 ${fmtRelDay(s.savedAt)}` : "입력 없음"}</td>
                      <td><Button variant="outline" size="s" onClick={() => toast(sendStudentReminders(date, c.id) ? `${classLabel(c)} 담임에게 알림을 보냈습니다.` : "배정된 담임 교사가 없습니다.")}>알림 보내기</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!pending.length && <p className="empty">모든 반이 출석을 완료했습니다.</p>}
          </div>
        </section>
        <BirthdayPanel />
      </div>
      <div className="grid split">
        <section className="panel">
          <h2>최근 학생 출석률</h2>
          <div className="chart">
            {dates.map((dt) => {
              const r = studentsSummary(d, dt, students).rate ?? 0;
              return (
                <div key={dt}>
                  <strong className="t-xs sb">{r}%</strong>
                  <span className={`barv ${dt === date ? "cur" : ""}`} style={{ height: `${Math.max(4, r * 0.75)}%` }} />
                  <span className="t-xs muted">{fmtMD(dt)}</span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <div className="row between"><h2>알림 발송 현황</h2><Link to="/admin/notify" className="btn outline s">설정</Link></div>
          <div className="row between"><span className="muted">자동 알림</span><strong className="sb">매주 일요일 {fmtTime12(NOTIFY_TIME)}</strong></div>
          <div className="row between"><span className="muted">이 주일 발송</span><strong className="sb">{logs.filter((l) => l.result === "성공").length}건 성공 · {logs.filter((l) => l.result !== "성공").length}건 실패</strong></div>
          <Note>알림 권한 미설정 교사 {noPush.length}명 — 앱 안의 알림 목록(종 아이콘)으로 안내됩니다.</Note>
        </section>
      </div>
    </Page>
  );
}

// ───────── A02 학생 목록 및 관리 ─────────
const STATUSES: StudentStatus[] = ["등록", "새친구", "장결자", "교회이동", "졸업"];
const statusTone = (s: StudentStatus) => (s === "등록" ? "success" : s === "새친구" ? "fresh" : s === "장결자" ? "warning" : "neutral");

function StudentForm({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const d = useData();
  const isNf = (id: string) => d.classes.find((c) => c.id === id)?.grade === 0;
  const firstClass = d.classes.find((c) => c.grade !== 0)?.id ?? "";
  const [f, setF] = useState<Omit<Student, "id">>(student ?? { name: "", classId: firstClass, gender: null, status: "등록", motherPhone: "", fatherPhone: "", allergy: "", visitor: false });
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f, v: string | boolean | null) => setF({ ...f, [k]: v });
  const [lastClass, setLastClass] = useState(firstClass); // 새친구반으로 바뀌기 전에 고른 반
  const pickClass = (id: string) => {
    if (!isNf(id)) setLastClass(id);
    set("classId", id);
  };
  /** 새로 등록할 때: '새친구'를 고르면 새친구반으로, 다른 상태로 되돌리면 전에 고른 반으로 */
  const pickStatus = (v: string) => {
    const status = v as StudentStatus;
    if (student) return set("status", status);
    if (status !== "새친구") return setF({ ...f, status, classId: isNf(f.classId) ? lastClass : f.classId });
    const group = d.classes.find((c) => c.id === f.classId)?.group;
    const nf = d.classes.find((c) => c.grade === 0 && c.group === group) ?? d.classes.find((c) => c.grade === 0);
    if (!nf) return setErr("새친구반을 찾을 수 없습니다.");
    setErr("");
    setF({ ...f, status, classId: nf.id });
  };
  const save = () => {
    if (!f.name.trim()) return setErr("이름을 입력해 주세요.");
    // 새로 등록하거나 있던 연락처를 모두 지울 때만 막는다 (이름만 일괄 등록한 학생의 반·상태는 고칠 수 있게)
    if (!f.motherPhone && !f.fatherPhone && (!student || student.motherPhone || student.fatherPhone)) return setErr(PARENT_REQUIRED);
    const c = d.classes.find((x) => x.id === f.classId);
    if (!c && f.status === "장결자") return setErr("장결자는 복귀할 반을 선택해 주세요.");
    upsertStudent({ ...f, name: f.name.trim(), id: student?.id });
    toast(student ? "학생 정보를 수정했습니다." : "학생을 등록했습니다.");
    onClose();
  };
  const inp = (label: string, k: "name" | "motherPhone" | "fatherPhone" | "allergy", ph: string) => {
    const tel = k === "motherPhone" || k === "fatherPhone";
    return <div className="field"><label>{label}</label><div className="input m"><input value={f[k]} placeholder={ph} type={tel ? "tel" : "text"} inputMode={tel ? "numeric" : undefined} maxLength={k === "allergy" ? 200 : undefined} onChange={(e) => set(k, tel ? formatPhone(e.target.value) : e.target.value)} aria-label={label} /></div></div>;
  };
  return (
    <Modal title={student ? "학생 정보 수정" : "학생 등록"} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button onClick={save}>저장</Button></>}>
      <div className="grid cols-2" style={{ gap: 12 }}>
        {inp("이름", "name", "학생 이름")}
        <div className="field"><label>성별</label>
          <div className="row g8" role="radiogroup" aria-label="성별">
            {(["남", "여"] as Gender[]).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={f.gender === g} className={`chip ${f.gender === g ? "on" : ""}`} style={{ minWidth: 64 }} onClick={() => set("gender", f.gender === g ? null : g)}>{g}</button>
            ))}
          </div>
        </div>
        <div className="field"><label>생년월일</label><div className="input m"><input type="date" value={f.birthDate ?? ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("birthDate", e.target.value || null)} aria-label="생년월일" /></div></div>
        <div className="field"><label>{f.status === "장결자" ? "원래 반 (복귀할 반)" : "반"}</label>
          <SelectBox label="반" value={f.classId} onChange={pickClass}>
            <option value="">반 미배정</option>
            {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)} (현재 {classCount(c.id)}명)</option>)}
          </SelectBox>
        </div>
        <div className="field"><label>상태</label>
          <SelectBox label="상태" value={statusForClass(f.classId, f.status)} onChange={pickStatus}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</SelectBox>
          {d.classes.find((c) => c.id === f.classId)?.grade === 0 ? <span className="t-xs muted">새친구반 학생은 '새친구' 상태가 됩니다</span> : f.status === "새친구" ? <span className="t-xs muted">새친구반이 아니면 '등록' 상태가 됩니다</span> : null}
        </div>
        {inp("엄마 연락처", "motherPhone", "010-0000-0000")}
        {inp("아빠 연락처", "fatherPhone", "010-0000-0000")}
        {inp("알레르기", "allergy", "예: 우유, 땅콩")}
      </div>
      <span className="t-xs muted">엄마·아빠 중 한 분의 연락처는 꼭 필요합니다.</span>
      {d.classes.find((c) => c.id === f.classId)?.grade === 0 && <label className="row g8 sb"><input type="checkbox" checked={f.visitor} onChange={(e) => set("visitor", e.target.checked)} />단순 방문 (3주 출석해도 반 배정 대상에서 제외)</label>}
      {err && <p className="c-error t-xs sb" role="alert">{err}</p>}
    </Modal>
  );
}

export function StudentDetailModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const d = useData();
  const dates = yearSundays(d);
  const c = classOf(d, student);
  const year = personRate(d.studentMarks, student.id, dates);
  const streak = consecutiveAbsences(d.studentMarks, student.id, dates);
  const showNotes = !!useMe()?.roles.includes("super"); // 심방노트는 최고 관리자만 본다
  const notes = showNotes ? d.notes.filter((n) => n.studentId === student.id) : [];
  return (
    <Modal title="학생 상세" onClose={onClose} wide>
      <div className="row g16">
        <PhotoAvatar name={student.name} photo={student.photo} size={64} />
        <div className="col g6 grow">
          <strong className="t-lg b">{student.name}</strong>
          <div className="row g6 wrap">
            {student.gender && <Badge>{student.gender}</Badge>}
            <Badge tone="info">{c ? classLabel(c) : "미배정"}</Badge>
            <Badge tone={statusTone(student.status)}>{student.status}</Badge>
            {student.visitor && <Badge>단순 방문</Badge>}
            {streak.count >= 2 && <Badge tone="error">{streak.count}주 연속 결석</Badge>}
          </div>
        </div>
        <div className="col" style={{ textAlign: "right" }}>
          <span className="t-xs muted">{d.settings.year}년 출석률</span>
          <strong className="t-2xl b">{pctText(year.rate)}</strong>
          <span className="t-xs muted">{year.p} / {year.total}주</span>
        </div>
      </div>
      <Allergy text={student.allergy} />
      <div className="grid cols-4" style={{ gap: 12 }}>
        <div className="col g4"><span className="t-xs muted">생년월일</span><strong className="sb num">{fmtBirth(student.birthDate) || "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">담임교사</span><strong className="sb">{c ? homeroomName(d, c.id) : "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">엄마</span><strong className="sb num">{student.motherPhone || "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">아빠</span><strong className="sb num">{student.fatherPhone || "-"}</strong></div>
      </div>
      <div className="row g12 wrap">
        {dates.slice(-10).map((dt) => (
          <div key={dt} className="col center g6"><span className="t-xs muted">{fmtMD(dt)}</span><MarkDot mark={d.studentMarks[`${dt}|${student.id}`]} /></div>
        ))}
      </div>
      {showNotes && <h3 className="t-base b">심방노트 {notes.length}건</h3>}
      {showNotes && notes.length === 0 && <p className="muted">작성된 심방노트가 없습니다.</p>}
      {notes.map((n) => (
        <div key={n.id} className="card pad col g6">
          <div className="row g8">{n.reason && <Badge tone="error">{n.reason}</Badge>}<span className="t-xs muted">{fmtDot(n.date)}</span></div>
          <p style={{ lineHeight: 1.5 }}>{n.content || "(내용 없음)"}</p>
          <span className="t-xs muted">{d.users.find((u) => u.id === n.authorId)?.name ?? "-"} · {fmtStamp(n.createdAt)}</span>
        </div>
      ))}
    </Modal>
  );
}


export function Students() {
  const d = useData();
  const { date } = useAdminDate();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [grade, setGrade] = useState(params.get("grade") ?? "");
  const [classId, setClassId] = useState(params.get("class") ?? "");
  // 기본은 '등록'. 장결자반 바로가기는 '장결자', 새친구반 바로가기는 '새친구', 주소에 status를 주면 그 값(빈 값이면 졸업 제외 전체)
  const fromNewFriend = d.classes.find((c) => c.id === params.get("class"))?.grade === 0;
  const defaultStatus = params.get("status") ?? (longGroupOf(params.get("class") ?? "") ? "장결자" : params.get("ready") === "1" || fromNewFriend ? "새친구" : "등록");
  const [status, setStatus] = useState(defaultStatus);
  const [mark, setMark] = useState("");
  const [streakOnly, setStreakOnly] = useState(false);
  // 생일: "" 전체, "this" 이번 달, "1"~"12" 그 달
  const [birth, setBirth] = useState(params.get("birth") ?? "");
  // 새친구반 반 배정 대상만 (대시보드 안내에서 들어올 때)
  const [readyOnly, setReadyOnly] = useState(params.get("ready") === "1");
  const readyIds = useMemo(() => new Set(newFriendsReady(d).map(({ s }) => s.id)), [d]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Student | null | "new">(null);
  const [detail, setDetail] = useState<Student | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const dates = useMemo(() => yearSundays(d), [d]);
  const me = useMe();
  // 조회 권한 일반 관리자는 보기만 한다 (DB 권한에서도 막음)
  const canEdit = !!me && !isStaffOnly(me);
  const canDeleteStudent = !!me && (me.roles.includes("admin") || me.roles.includes("super"));
  const removeStudent = async (s: Student) => {
    const marks = Object.keys(d.studentMarks).filter((k) => k.endsWith(`|${s.id}`)).length;
    const notes = d.notes.filter((n) => n.studentId === s.id).length;
    const extra = marks || notes ? `\n출석 기록 ${marks}건, 심방노트 ${notes}건도 함께 지워집니다.` : "";
    if (!window.confirm(`${s.name} 학생을 삭제할까요?${extra}\n삭제하면 되돌릴 수 없습니다.\n(기록을 남기려면 삭제 대신 상태를 '교회이동'으로 바꿔 주세요.)`)) return;
    const err = await deleteStudent(s.id);
    if (err) return toast(err, "error");
    setSel((prev) => { const n = new Set(prev); n.delete(s.id); return n; });
    toast(`${s.name} 학생을 삭제했습니다.`);
  };
  const removeSelected = async () => {
    const ids = [...sel];
    const marks = Object.keys(d.studentMarks).filter((k) => sel.has(k.slice(k.indexOf("|") + 1))).length;
    const notes = d.notes.filter((n) => sel.has(n.studentId)).length;
    const extra = marks || notes ? `\n출석 기록 ${marks}건, 심방노트 ${notes}건도 함께 지워집니다.` : "";
    if (!window.confirm(`선택한 학생 ${ids.length}명을 삭제할까요?${extra}\n삭제하면 되돌릴 수 없습니다.`)) return;
    const err = await deleteStudents(ids);
    if (err) return toast(err, "error");
    setSel(new Set());
    toast(`${ids.length}명을 삭제했습니다.`);
  };

  const rows = useMemo(() => {
    const term = q.trim().replace(/-/g, "");
    return d.students
      .map((s) => ({ s, c: classOf(d, s), teacher: homeroomName(d, s.classId) }))
      .filter(({ s, c, teacher }) => {
        if (term && !(s.name.includes(term) || s.motherPhone.replace(/-/g, "").includes(term) || s.fatherPhone.replace(/-/g, "").includes(term) || teacher.includes(term))) return false;
        if (group && String(c?.group) !== group) return false;
        if (grade && String(c?.grade) !== grade) return false;
        const lg = longGroupOf(classId);
        if (lg && (s.status !== "장결자" || c?.group !== lg)) return false;
        if (classId === "none" ? !!c : classId && !lg && (s.classId !== classId || s.status === "장결자")) return false;
        if (status ? s.status !== status : s.status === "졸업") return false; // 졸업생은 상태 필터에서 '졸업'을 골랐을 때만 보인다
        const m = d.studentMarks[`${date}|${s.id}`];
        if (mark && (mark === "U" ? !!m : m !== mark)) return false;
        if (streakOnly && consecutiveAbsences(d.studentMarks, s.id, dates).count < 2) return false;
        if (readyOnly && !readyIds.has(s.id)) return false;
        if (birth && s.birthDate?.slice(5, 7) !== String(birth === "this" ? +todayISO().slice(5, 7) : +birth).padStart(2, "0")) return false;
        return true;
      })
      .sort((a, b) => (birth ? (a.s.birthDate ?? "").slice(8).localeCompare((b.s.birthDate ?? "").slice(8)) : 0) || (a.c && b.c ? d.classes.indexOf(a.c) - d.classes.indexOf(b.c) : 0) || a.s.name.localeCompare(b.s.name, "ko"));
  }, [d, q, group, grade, classId, status, mark, streakOnly, birth, readyOnly, readyIds, date, dates]);

  const view = rows;
  const reset = () => { setQ(""); setGroup(""); setGrade(""); setClassId(""); setStatus("등록"); setMark(""); setStreakOnly(false); setBirth(""); setReadyOnly(false); };
  const upd = (f: (v: string) => void) => (v: string) => f(v);
  /** 반 필터: 새친구반을 고르면 상태를 '새친구'로, 새친구반에서 다른 반으로 바꾸면 '등록'으로 맞춘다 */
  const pickClass = (v: string) => {
    const nf = d.classes.find((c) => c.id === v)?.grade === 0;
    if (nf && status !== "새친구" && status !== "") setStatus("새친구");
    else if (!nf && status === "새친구" && !longGroupOf(v)) setStatus("등록");
    setClassId(v);
  };
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };

  const fmtAt = (iso?: string | null) => (iso ? iso.slice(0, 10) : "");
  /** 선택한 학생의 명부 + 지금까지의 심방노트 전체 (졸업 전 보관용). 노트 1건이 1줄, 노트가 없으면 학생 1줄 */
  const exportWithNotes = () => {
    // 일반 관리자는 심방 답변을 볼 수 없다 (답변 칸은 비워 둔다)
    const canSeeReply = !!me?.roles.includes("super");
    const picked = d.students.filter((s) => sel.has(s.id)).map((s) => ({ s, c: classOf(d, s) })).sort((a, b) => (a.c && b.c ? d.classes.indexOf(a.c) - d.classes.indexOf(b.c) : 0) || a.s.name.localeCompare(b.s.name, "ko"));
    const uname = (id?: string | null) => d.users.find((u) => u.id === id)?.name ?? "";
    const lines = picked.flatMap(({ s, c }) => {
      const info = [s.name, s.gender ?? "", fmtBirth(s.birthDate), c ? `${c.group}부` : "", c ? c.grade || "새친구반" : "", c && c.grade ? c.name || c.no : "", homeroomName(d, s.classId), s.motherPhone, s.fatherPhone, s.allergy, s.status, pctText(personRate(d.studentMarks, s.id, dates).rate)];
      const notes = (canSeeReply ? d.notes : []).filter((n) => n.studentId === s.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      return notes.length ? notes.map((n) => [...info, notes.length, n.date, n.reason ?? "", n.content, uname(n.authorId), canSeeReply ? threadText(d, n) : "", (() => { const r = canSeeReply ? lastPastorReply(d, n) : undefined; return r ? uname(r.authorId) : ""; })(), (() => { const r = canSeeReply ? lastPastorReply(d, n) : undefined; return r ? fmtAt(r.createdAt) : ""; })()]) : [[...info, 0, "", "", "", "", "", "", ""]];
    });
    download(`학생_심방노트_${date}.csv`, toCSV([["이름", "성별", "생년월일", "그룹", "나이", "반", "담임교사", "엄마 연락처", "아빠 연락처", "알레르기", "상태", "출석률", "심방노트 수", "심방 주일", "결석 사유", "심방노트 내용", "작성 교사", "심방 답변·답글 (대화 순서대로)", "마지막 답변자", "마지막 답변일"], ...lines]));
    toast(`${picked.length}명의 명부와 심방노트를 내려받았습니다.`);
  };
  const graduate = async () => {
    const picked = d.students.filter((s) => sel.has(s.id));
    if (!window.confirm(`선택한 ${picked.length}명을 졸업 처리할까요?\n\n· 학생 관리 목록, 출석부, 통계에서 보이지 않게 됩니다.\n· 출석 기록과 심방노트는 지워지지 않습니다.\n· 상태 필터에서 '졸업'을 고르면 다시 볼 수 있습니다.\n\n먼저 '선택 학생 Excel (심방노트 포함)'으로 내려받아 두셨나요?`)) return;
    const err = await graduateStudents([...sel]);
    if (err) return toast(err, "error");
    toast(`${picked.length}명을 졸업 처리했습니다.`);
    setSel(new Set());
  };
  const allSelected = rows.length > 0 && rows.every(({ s }) => sel.has(s.id));
  const toggleAll = () => setSel(allSelected ? new Set() : new Set(rows.map(({ s }) => s.id)));

  const exportCsv = () =>
    download(`학생명부_${date}.csv`, toCSV([["이름", "성별", "생년월일", "그룹", "나이", "반", "담임교사", "엄마 연락처", "아빠 연락처", "알레르기", "상태", "출석률"], ...rows.map(({ s, c, teacher }) => [s.name, s.gender ?? "", fmtBirth(s.birthDate), c ? `${c.group}부` : "", c ? (c.grade ? gradeShortName(c.grade) : "새친구반") : "", c && c.grade ? c.name || c.no : "", teacher, s.motherPhone, s.fatherPhone, s.allergy, s.status, pctText(personRate(d.studentMarks, s.id, dates).rate)])]));

  /** 학생 CSV 일괄 등록. 규칙: docs/학생_CSV_일괄등록_규칙.md */
  const importCsv = async (file: File) => {
    const all = parseCSV(await file.text());
    const clean = (v?: string) => (v ?? "").trim();
    const digits = (v?: string) => clean(v).replace(/[^0-9]/g, "");
    // 첫 줄 제목으로 칸을 찾는다. 성별·생년월일 칸이 없는 예전 양식도 받는다
    const head = (all[0] ?? []).map((h) => h.replace(/\s/g, ""));
    const re = { name: /^이름/, sex: /성별/, birth: /생년월일|생일/, g: /^(그룹|부)$/, gr: /나이|학년/, no: /^반$/, mother: /^(엄마|어머니|모)/, father: /^(아빠|아버지|부연락처)/, allergy: /알레르기|알러지/, st: /^상태$/ };
    const known = (h?: string) => !!h && (Object.values(re).some((r) => r.test(h)) || /담임|출석률/.test(h));
    // 제목을 못 찾으면 예전 양식의 자리로 읽되, 그 자리가 다른 칸이면 읽지 않는다 (엉뚱한 값으로 덮어쓰지 않게)
    const col = (r: RegExp, fallback: number) => { const i = head.findIndex((h) => r.test(h)); return i >= 0 ? i : fallback >= 0 && !known(head[fallback]) ? fallback : -1; };
    const base = 1 + (head.some((h) => re.sex.test(h)) ? 1 : 0) + (head.some((h) => re.birth.test(h)) ? 1 : 0);
    const idx = { name: col(re.name, 0), sex: col(re.sex, -1), birth: col(re.birth, -1), g: col(re.g, base), gr: col(re.gr, base + 1), no: col(re.no, base + 2), mother: col(re.mother, base + 3), father: col(re.father, base + 4), allergy: col(re.allergy, -1), st: col(re.st, -1) };
    const lines = all.slice(1).map((r) => { const at = (i: number) => (i >= 0 ? clean(r[i]) : ""); return { name: at(idx.name), sex: at(idx.sex), birth: parseBirth(at(idx.birth)), g: at(idx.g), gr: at(idx.gr), no: at(idx.no), mother: formatPhone(at(idx.mother)), father: formatPhone(at(idx.father)), allergy: at(idx.allergy).slice(0, 200), st: at(idx.st).replace(/\s/g, "") }; }).filter((l) => l.name);
    if (!lines.length) return toast("등록할 학생이 없습니다. 첫 칸에 학생 이름이 있는지 확인해 주세요.", "error");
    let added = 0;
    let updated = 0;
    let noPhone = 0;
    const dup: string[] = []; // 같은 이름이 여러 명이라 고르지 못해 새로 추가
    const kept: string[] = []; // 적힌 반이 앱에 없어 기존 반 유지
    const badStatus: string[] = [];
    const unassigned: string[] = [];
    for (const l of lines) {
      const gender: Gender | null = /^(남|남자|M)$/i.test(l.sex) ? "남" : /^(여|여자|F)$/i.test(l.sex) ? "여" : null;
      const status = STATUSES.find((x) => x === l.st);
      if (l.st && !status) badStatus.push(l.name);
      // 나이·반·상태 칸에 '새친구'라고 적으면 그 부의 새친구반 (한 부뿐이면 그룹을 비워도 된다)
      const nf = /새친구/.test(l.gr + l.no + l.st);
      const g = digits(l.g) || (nf && GROUPS.length === 1 ? String(GROUPS[0]) : "");
      const c = nf ? d.classes.find((x) => x.grade === 0 && String(x.group) === g) : classByName(d.classes, Number(g), l.no) ?? d.classes.find((x) => String(x.group) === g && x.grade === parseGrade(l.gr) && String(x.no) === digits(l.no));
      // 이름이 한 명이면 그 학생. 앱이나 파일에 같은 이름이 여러 명이면 생년월일·부모 연락처로 고르고, 못 고르면 새로 추가한다
      const named = d.students.filter((x) => x.status !== "졸업" && x.name.trim() === l.name);
      const phones = [l.mother, l.father].filter(Boolean).map(digits);
      const many = named.length > 1 || lines.filter((x) => x.name === l.name).length > 1;
      const same = many ? named.filter((x) => (l.birth || phones.length) && (!l.birth || x.birthDate === l.birth) && (!phones.length || [x.motherPhone, x.fatherPhone].some((p) => phones.includes(digits(p))))) : named;
      const cur = same.length === 1 ? same[0] : undefined;
      if (cur) {
        // 채운 칸만 덮어쓴다. 반은 그룹·나이·반이 모두 있고 앱에 그 반이 있을 때만
        const to = nf || (l.g && l.gr && l.no) ? c : undefined;
        if (!to && (nf || l.g || l.gr || l.no)) kept.push(l.name);
        upsertStudent({ ...cur, gender: gender ?? cur.gender, birthDate: l.birth ?? cur.birthDate, classId: to ? to.id : cur.classId, status: status ?? cur.status, motherPhone: l.mother || cur.motherPhone, fatherPhone: l.father || cur.fatherPhone, allergy: l.allergy || cur.allergy });
        updated++;
      } else {
        if (named.length) dup.push(l.name);
        if (!c) unassigned.push(l.name);
        if (!phones.length) noPhone++;
        upsertStudent({ name: l.name, gender, birthDate: l.birth, classId: c ? c.id : "", status: status ?? "등록", motherPhone: l.mother, fatherPhone: l.father, allergy: l.allergy, visitor: false });
        added++;
      }
    }
    const who = (list: string[]) => `${list.slice(0, 3).join(", ")}${list.length > 3 ? ` 외 ${list.length - 3}명` : ""}`;
    toast([
      `${added}명 새로 등록 · ${updated}명 기존 정보 덮어씀`,
      dup.length && `같은 이름이 여러 명이라 새로 추가: ${who(dup)}`,
      kept.length && `반을 찾지 못해 기존 반 유지: ${who(kept)}`,
      badStatus.length && `상태 칸을 읽지 못함: ${who(badStatus)}`,
      noPhone && `새 학생 ${noPhone}명은 부모 연락처가 없습니다`,
      unassigned.length && `새 학생 ${unassigned.length}명은 반 미배정: ${who(unassigned)} — 반 필터 '미배정'에서 반을 지정해 주세요.`,
    ].filter(Boolean).join(" · "));
    if (unassigned.length) { setClassId("none"); setStatus(""); }
  };

  return (
    <Page title="학생 관리" sub={canEdit ? "학생 등록·검색·반 이동·상태를 관리합니다" : "학생 정보를 찾아봅니다 (보기 전용)"}>
      <section className="panel filter-panel">
        <div className="input m">
          <Icon name="search" size={16} />
          <input placeholder="이름, 부모 전화번호, 담당 교사로 검색" value={q} onChange={(e) => upd(setQ)(e.target.value)} aria-label="학생 검색" />
        </div>
        <div className="filter-row">
          <SelectBox label="그룹" value={group} onChange={upd(setGroup)}><option value="">그룹: 전체</option><option value="1">그룹: 1부</option><option value="2">그룹: 2부</option></SelectBox>
          <SelectBox label="나이" value={grade} onChange={upd(setGrade)}><option value="">나이: 전체</option>{GRADES.map((g) => <option key={g} value={g}>나이: {gradeName(g)}</option>)}</SelectBox>
          <SelectBox label="반" value={classId} onChange={pickClass}><option value="">반: 전체</option>{d.classes.filter((c) => (!group || String(c.group) === group) && (!grade || String(c.grade) === grade)).map((c) => <option key={c.id} value={c.id}>반: {classLabel(c)}</option>)}{GROUPS.filter((g) => !group || String(g) === group).map((g) => <option key={g} value={longClassId(g)}>반: {longLabel(g)}</option>)}<option value="none">반: 미배정</option></SelectBox>
          <SelectBox label="상태" value={status} onChange={upd(setStatus)}><option value="">상태: 전체</option>{STATUSES.map((s) => <option key={s} value={s}>상태: {s}</option>)}</SelectBox>
          <SelectBox label="출석 상태" value={mark} onChange={upd(setMark)}><option value="">출석 상태: 전체</option><option value="P">출석 상태: 출석</option><option value="A">출석 상태: 결석</option><option value="U">출석 상태: 미확인</option></SelectBox>
          <SelectBox label="생일" value={birth} onChange={upd(setBirth)}><option value="">생일: 전체</option><option value="this">생일: 이번 달 생일</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)}>생일: {i + 1}월</option>)}</SelectBox>
          {readyIds.size > 0 && <label className="chk"><input type="checkbox" checked={readyOnly} onChange={(e) => { setReadyOnly(e.target.checked); if (e.target.checked) setStatus(""); }} />새친구 반 배정 대상 ({readyIds.size})</label>}
          <label className="chk"><input type="checkbox" checked={streakOnly} onChange={(e) => setStreakOnly(e.target.checked)} />연속 결석만</label>
          <span className="spacer" />
          <button type="button" className="filter-reset" onClick={reset}>필터 초기화</button>
        </div>
      </section>
      <section className="panel">
        <div className="row between wrap g8">
          <h2>검색 결과 {rows.length}명{sel.size > 0 && <span className="muted sb"> · {sel.size}명 선택됨</span>}</h2>
          {canEdit && <div className="row g8 wrap">
            <Button variant="outline" size="s" disabled={!sel.size} onClick={() => { setMoveTo(""); setMoving(true); }}>선택 학생 반 이동</Button>
            <Button variant="outline" size="s" disabled={!sel.size} onClick={exportWithNotes}><Icon name="download" size={14} />선택 학생 Excel (심방노트 포함)</Button>
            <Button variant="outline" size="s" className="btn-del" disabled={!sel.size} onClick={() => void graduate()}>선택 학생 졸업 처리</Button>
            {canDeleteStudent && <Button variant="outline" size="s" className="btn-del" disabled={!sel.size} onClick={() => void removeSelected()}><Icon name="trash" size={14} />선택 학생 삭제</Button>}
            <Button variant="outline" size="s" onClick={exportCsv}><Icon name="download" size={14} />Excel 다운로드</Button>
            <Button variant="secondary" size="s" onClick={() => fileRef.current?.click()}>Excel/CSV 일괄 등록</Button>
            <Button variant="outline" size="s" className="btn-line" onClick={() => download("학생_일괄등록_양식.csv", toCSV([["이름", "성별", "생년월일", "그룹", "나이", "반", "엄마 연락처", "아빠 연락처", "알레르기", "상태"], ["홍길동", "남", "2023-03-07", `${GROUPS[0]}부`, gradeShortName(GRADES[0]), 2, "010-0000-0000", "010-0000-0000", "우유, 땅콩", ""], ["김하늘", "여", "2022-11-21", `${GROUPS[GROUPS.length - 1]}부`, gradeShortName(GRADES[1] ?? GRADES[0]), 1, "010-0000-0000", "", "", ""]]))}><Icon name="download" size={14} />양식 받기</Button>
            <Button size="s" onClick={() => setEdit("new")}><Icon name="plus" size={14} />학생 등록</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
          </div>}
        </div>
        <div className="tablewrap">
          <table className="tbl">
            <thead><tr>{canEdit && <th style={{ width: 36 }}><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="검색 결과 전체 선택" title="검색 결과 전체 선택" /></th>}<th>학생</th><th>성별</th><th>생년월일</th><th>그룹</th><th>나이</th><th>반</th><th>담임교사</th><th>엄마 연락처</th><th>아빠 연락처</th><th>상태</th><th>출석률</th><th>관리</th></tr></thead>
            <tbody>
              {view.map(({ s, c, teacher }) => (
                <tr key={s.id}>
                  {canEdit && <td><input type="checkbox" checked={sel.has(s.id)} onChange={() => toggle(s.id)} aria-label={`${s.name} 선택`} /></td>}
                  <td><span className="row g8"><PhotoAvatar name={s.name} photo={s.photo} size={40} /><span className="col g4"><strong className="sb">{s.name}</strong><Allergy text={s.allergy} /></span>{s.visitor && <Badge>단순 방문</Badge>}{readyIds.has(s.id) && <Badge tone="warning">반 배정 대상</Badge>}</span></td>
                  <td>{s.gender ?? "-"}</td>
                  <td className="num">{fmtBirth(s.birthDate) || "-"}</td>
                  <td>{c ? `${c.group}부` : "-"}</td><td>{c ? (c.grade ? gradeName(c.grade) : "새친구") : "-"}</td><td>{s.status === "장결자" ? <span className="col"><span className="sb c-warning">장결자반</span>{c && <span className="t-xs muted">원래 {c.name || `${c.no}반`}</span>}</span> : c ? (c.grade ? c.name || `${c.no}반` : "새친구반") : <span className="sb c-warning">미배정</span>}</td>
                  <td>{s.status === "장결자" ? "-" : teacher}</td>
                  <td className="num">{s.motherPhone || "-"}</td><td className="num">{s.fatherPhone || "-"}</td>
                  <td><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                  <td className="sb num">{pctText(personRate(d.studentMarks, s.id, dates).rate)}</td>
                  <td><span className="row g6"><Button variant="outline" size="s" onClick={() => setDetail(s)}>상세</Button>{canEdit && <RowMenu label={`${s.name} 더보기`} items={[{ icon: "edit", label: "수정", onSelect: () => setEdit(s) }, ...(canDeleteStudent ? [{ icon: "trash", label: "삭제", danger: true, onSelect: () => void removeStudent(s) }] : [])]} />}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">조건에 맞는 학생이 없습니다.</p>}
        </div>
      </section>
      {edit && <StudentForm student={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {detail && <StudentDetailModal student={detail} onClose={() => setDetail(null)} />}
      {moving && (
        <Modal title={`선택 학생 ${sel.size}명 반 이동`} onClose={() => setMoving(false)} footer={<><Button variant="outline" onClick={() => setMoving(false)}>취소</Button><Button disabled={!moveTo} onClick={() => { const e = moveStudents([...sel], moveTo); if (e) return toast(e, "error"); toast("반을 이동했습니다. 이전 출석 기록은 그대로 보존됩니다."); setSel(new Set()); setMoving(false); }}>이동</Button></>}>
          <SelectBox label="이동할 반" value={moveTo} onChange={setMoveTo}>
            <option value="">이동할 반 선택</option>
            {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)} (현재 {classCount(c.id)}명)</option>)}
            {GROUPS.map((g) => <option key={g} value={longClassId(g)}>{longLabel(g)} (교사 배정 없음)</option>)}
          </SelectBox>
          <Note>반을 옮겨도 이전 출석 기록과 심방노트는 보존됩니다. 장결자반으로 옮기면 상태가 '장결자'가 되고, 장결자반에서 일반 반으로 옮기면 '등록'으로 돌아옵니다.</Note>
        </Modal>
      )}
    </Page>
  );
}

// ───────── A03 그룹·반 관리 ─────────
/** 반 박스의 '명단 보기': 그 반 학생만 (카드의 '현재 N명'과 같은 기준: 등록 + 새친구). 누르면 학생 상세 */
function RosterModal({ cls, onClose }: { cls: ClassRoom; onClose: () => void }) {
  const d = useData();
  const [detail, setDetail] = useState<Student | null>(null);
  const list = d.students.filter((s) => s.classId === cls.id && attendsClass(s.status)).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  if (detail) return <StudentDetailModal student={detail} onClose={() => setDetail(null)} />;
  return (
    <Modal title={`${classLabel(cls)} 명단 (${list.length}명)`} onClose={onClose} footer={<Button onClick={onClose}>닫기</Button>}>
      {list.length === 0 ? <p className="muted">이 반에 학생이 없습니다.</p> : (
        <ul className="roster">
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setDetail(s)} aria-label={`${s.name} 상세 보기`}>
                <PhotoAvatar name={s.name} photo={s.photo} size={36} />
                <strong className="sb">{s.name}</strong>
                <span className="t-xs muted num">{[s.gender, fmtBirth(s.birthDate)].filter(Boolean).join(" · ")}</span>
                <Icon name="right" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** 반 이름 바꾸기. 비워 두고 저장하면 기본 이름(나이 + 번호)으로 돌아간다 */
function RenameClassModal({ cls, onClose }: { cls: ClassRoom; onClose: () => void }) {
  const [name, setName] = useState(classShort(cls));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const e = await renameClass(cls.id, name);
    setBusy(false);
    if (e) return setErr(e);
    toast("반 이름을 저장했습니다.");
    onClose();
  };
  return (
    <Modal title="반 이름 변경" onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "저장 중…" : "저장"}</Button></>}>
      <div className="field"><label>반 이름</label><div className="input m"><input value={name} maxLength={CLASS_NAME_MAX} placeholder={classDefaultName(cls)} aria-label="반 이름" autoFocus onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void save(); }} /></div></div>
      <Note>비워 두고 저장하면 기본 이름 '{classDefaultName(cls)}'으로 돌아갑니다. 이름만 바뀌고 학생, 담당 교사, 출석 기록은 그대로입니다.</Note>
      {err && <p className="c-error t-xs sb" role="alert">{err}</p>}
    </Modal>
  );
}

function AssignModal({ cls, onClose }: { cls: ClassRoom; onClose: () => void }) {
  const d = useData();
  // 그 부에 소속된 교사만 고를 수 있다 (1부·2부를 함께 맡는 교사는 없다)
  const same = d.users.filter((u) => (u.roles.includes("teacher") || u.roles.includes("head")) && u.active && u.group === cls.group); // 부장교사도 반을 맡을 수 있다
  const cur = (k: "담임" | "보조") => d.assignments.filter((a) => a.classId === cls.id && a.kind === k).map((a) => a.userId);
  // 다른 반을 이미 맡은 교사는 고를 수 없다
  const busy = (id: string) => otherClass(id, cls.id);
  const [main, setMain] = useState(cur("담임")[0] ?? "");
  const [subs, setSubs] = useState<string[]>(cur("보조"));
  return (
    <Modal title={`${classLabel(cls)} 교사 배정`} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button onClick={() => { const e = setAssignment(cls.id, "담임", main ? [main] : []) ?? setAssignment(cls.id, "보조", subs.filter((x) => x !== main)); if (e) return toast(e, "error"); toast("교사 배정을 저장했습니다."); onClose(); }}>저장</Button></>}>
      {(["담임", "보조"] as const).map((kind) => {
        const isMain = kind === "담임";
        const picked = (id: string) => (isMain ? main === id : subs.includes(id));
        const toggle = (id: string) => {
          if (isMain) {
            setMain(main === id ? "" : id);
            setSubs(subs.filter((x) => x !== id)); // 담임으로 고르면 보조에서는 뺀다
          } else setSubs(subs.includes(id) ? subs.filter((x) => x !== id) : [...subs, id]);
        };
        const chip = (u: User) => {
          const on = picked(u.id);
          const b = busy(u.id);
          return (
            <button key={u.id} type="button" className={`chip ${on ? "on" : ""}`} aria-pressed={on} disabled={!!b && !on} title={b ? `${classShort(b)}을(를) 이미 맡고 있습니다` : undefined} onClick={() => toggle(u.id)}>
              {u.name}{b ? ` (${classShort(b)} 배정됨)` : ""}
            </button>
          );
        };
        const visible = (list: User[]) => list.filter((u) => (isMain ? true : u.id !== main));
        const pickedName = isMain ? (main ? d.users.find((u) => u.id === main)?.name : null) : null;
        return (
          <div key={kind} className="field">
            <label>{isMain ? "담임 (한 명)" : "보조 (필요한 경우만)"}{isMain && <span className="muted" style={{ fontWeight: 400 }}> · {pickedName ?? "미배정"}</span>}</label>
            <div className="row wrap g8">{visible(same).map(chip)}</div>
          </div>
        );
      })}
      <Note>배정 원칙: 한 반에 담임은 한 명이고, 필요하면 보조 교사를 둘 수 있습니다. 한 교사는 소속된 부의 반 하나만 맡습니다. 보조 교사도 배정된 반의 출석체크를 할 수 있습니다. 변경 내역은 감사 로그에 기록됩니다.</Note>
    </Modal>
  );
}

export function Classes() {
  const d = useData();
  const [g, setG] = useState<"1" | "2">("1");
  const [assign, setAssign] = useState<ClassRoom | null>(null);
  const [adding, setAdding] = useState(false);
  const [grade, setGrade] = useState("4");
  const [roster, setRoster] = useState<ClassRoom | null>(null);
  const [renaming, setRenaming] = useState<ClassRoom | null>(null);
  const group = Number(g) as 1 | 2;
  const list = d.classes.filter((c) => c.group === group);
  const total = groupStudents(d, group).length;
  const names = (cid: string, k: "담임" | "보조") => d.assignments.filter((a) => a.classId === cid && a.kind === k).map((a) => d.users.find((u) => u.id === a.userId)?.name).filter(Boolean).join(", ") || "미배정";
  const readyList = newFriendsReady(d);
  const readyHere = (cid: string) => readyList.filter(({ s }) => s.classId === cid).length;
  /** 카드용 이름: 비어 있으면 흐린 '미배정' */
  const teacherName = (cid: string, k: "담임" | "보조") => {
    const v = names(cid, k);
    return v === "미배정" ? <span className="cc-none">{k}교사 미배정</span> : v;
  };
  const count = (n: 1 | 2) => d.classes.filter((c) => c.group === n).length;
  const violations = assignmentViolations();
  const removeClass = (c: ClassRoom) => {
    const members = d.students.filter((s) => s.classId === c.id).length;
    if (members) return toast(`${classLabel(c)}에 학생 ${members}명이 있어 삭제할 수 없습니다. 먼저 '학생 이동'으로 다른 반에 옮겨 주세요.`, "error");
    const teachers = d.assignments.filter((a) => a.classId === c.id).length;
    if (!window.confirm(`${classLabel(c)}을(를) 삭제할까요?${teachers ? `\n배정된 교사 ${teachers}명의 담당이 해제됩니다.` : ""}\n삭제한 반은 되돌릴 수 없습니다.`)) return;
    const err = deleteClass(c.id);
    toast(err ?? `${classLabel(c)}을(를) 삭제했습니다.`, err ? "error" : "info");
  };
  return (
    <Page title="그룹·반 관리" sub={`${GROUPS_TEXT} 그룹과 나이별 반, 담당 교사를 관리합니다`}>
      <div className="row between wrap g12">
        <div className="row g16 wrap">
          <span className="grp-seg"><Seg value={g} options={GROUPS.map((x) => [String(x) as "1" | "2", `${x}부 · ${count(x)}개 반`] as const)} onChange={setG} /></span>
          <span className="muted sb">{g}부 등록 {total}명</span>
        </div>
        <Button className="add-class-btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} />반 추가</Button>
      </div>
      {violations.length > 0 && <Note warm icon="warning">배정 원칙(소속된 부의 한 반만)에 맞지 않는 교사가 있습니다: {violations.map((v) => `${v.user.name}(${v.classes.map(classLabel).join("·")})`).join(", ")}. 해당 반의 '교사 배정'에서 한 반만 남겨 주세요.</Note>}
      <div className={`grp-zone g${g}`}>
      <div className="grp-head"><span className="grp-mark">{g}부</span><strong className="t-lg b">{g}부 반 목록</strong><span className="muted t-xs">{count(group)}개 반 · 등록 {total}명</span></div>
      {[0, ...GRADES].filter((gr) => list.some((c) => c.grade === gr)).map((gr) => (
        <section key={gr} className="col g12">
          <h2 className="t-base b">{gradeName(gr)}{!gr && <span className="muted t-sm" style={{ fontWeight: 400, marginLeft: 8 }}>{NEW_FRIEND_WEEKS}주 연속 출석하면 반 배정 대상이 됩니다</span>}</h2>
          <div className="grid cols-4 class-grid" style={{ gap: 16 }}>
            {list.filter((c) => c.grade === gr).map((c) => {
              const n = classCount(c.id);
              return (
                <div key={c.id} className="class-card">
                  <div className="cc-top">
                    <div className="cc-info">
                      <strong className="cc-name">{classShort(c)}</strong>
                      <div className="cc-meta">
                        <p className="cc-teachers">
                          <span className="cc-main">{teacherName(c.id, "담임")}</span>
                          <span className="cc-count">현재 {n}명{c.grade === 0 && readyHere(c.id) > 0 && <> · <Link to="/admin/students?ready=1" className="sb c-warning">반 배정 대상 {readyHere(c.id)}명</Link></>}</span>
                        </p>
                        {names(c.id, "보조") !== "미배정" && <p className="cc-sub">보조교사 {names(c.id, "보조")}</p>}
                      </div>
                    </div>
                    <RowMenu vertical label={`${classShort(c)} 더보기`} items={[{ icon: "edit", label: "이름 변경", disabled: c.grade === 0, onSelect: () => setRenaming(c) }, { icon: "trash", label: "반 삭제", danger: true, disabled: c.grade === 0, onSelect: () => removeClass(c) }]} />
                  </div>
                  <div className="row g8 class-actions">
                    <Button variant="outline" size="s" onClick={() => setRoster(c)}>명단 보기</Button>
                    <Button variant="outline" size="s" onClick={() => setAssign(c)}>교사 배정</Button>
                    <Link to={`/admin/students?class=${c.id}`} className="btn outline s">학생 이동</Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      </div>
      {assign && <AssignModal cls={assign} onClose={() => setAssign(null)} />}
      {renaming && <RenameClassModal cls={renaming} onClose={() => setRenaming(null)} />}
      {roster && <RosterModal cls={roster} onClose={() => setRoster(null)} />}
      {adding && (
        <Modal title={`${g}부 반 추가`} onClose={() => setAdding(false)} footer={<><Button variant="outline" onClick={() => setAdding(false)}>취소</Button><Button onClick={() => { addClass(group, Number(grade)); toast("반을 추가했습니다."); setAdding(false); }}>추가</Button></>}>
          <div className="field"><label>나이</label><SelectBox label="나이" value={grade} onChange={setGrade}>{GRADES.map((x) => <option key={x} value={x}>{gradeName(x)}</option>)}</SelectBox></div>
          <Note>새 반은 해당 나이의 다음 번호로 만들어집니다.</Note>
        </Modal>
      )}
    </Page>
  );
}

// ───────── A04 교사 및 계정 관리 ─────────
export function TempPasswordModal({ loginId, password, onClose }: { loginId: string; password: string; onClose: () => void }) {
  return (
    <Modal title="임시 비밀번호 발급" onClose={onClose} footer={<Button onClick={onClose}>확인</Button>}>
      <p>아래 임시 비밀번호를 본인에게 직접 전달해 주세요. 이 창을 닫으면 다시 볼 수 없습니다.</p>
      <div className="card pad col g8">
        <div className="row between"><span className="muted">아이디</span><strong className="sb">{loginId}</strong></div>
        <div className="row between"><span className="muted">임시 비밀번호</span><strong className="t-lg b num">{password}</strong></div>
      </div>
      <Note>다음 로그인 시 비밀번호 변경이 필수이며, 발급 내역은 감사 로그에 기록됩니다.</Note>
    </Modal>
  );
}

/** 생년월일 입력 칸 (양력·음력). 다음 생일의 양력 날짜를 보여 준다 */
function BirthField({ birth, lunar, setBirth, setLunar }: { birth: string; lunar: boolean; setBirth: (v: string) => void; setLunar: (v: boolean) => void }) {
  const date = parseTeacherBirth(birth, lunar);
  const next = date && nextBirthday(date, lunar);
  return (
    <div className="field"><label>생년월일</label>
      <div className="row g8">
        <div className="input m" style={{ flex: "1 1 0", width: 0, minWidth: 0 }}><input style={{ minWidth: 0 }} value={birth} onChange={(e) => setBirth(e.target.value)} inputMode="decimal" placeholder="1980.03.07" aria-label="생년월일" /></div>
        <Seg value={lunar ? "lunar" : "solar"} options={[["solar", "양력"], ["lunar", "음력"]] as const} onChange={(v) => setLunar(v === "lunar")} />
      </div>
      {next && <span className="t-xs muted">다음 생일: {+next.slice(0, 4)}년 {+next.slice(5, 7)}월 {+next.slice(8)}일{lunar ? " (양력으로 바꾼 날짜)" : ""}</span>}
    </div>
  );
}

/** 팀 이름 추가·삭제 */
function TeamsModal({ onClose }: { onClose: () => void }) {
  const d = useData();
  const [name, setName] = useState("");
  const add = () => {
    const err = addTeam(name);
    if (err) return toast(err, "error");
    setName("");
  };
  return (
    <Modal title="팀 관리" onClose={onClose} footer={<Button onClick={onClose}>닫기</Button>}>
      <div className="row g8">
        <div className="input m grow"><input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) add(); }} maxLength={12} placeholder="새 팀 이름 (예: 찬양팀)" aria-label="새 팀 이름" /></div>
        <Button disabled={!name.trim()} onClick={add}>추가</Button>
      </div>
      <div className="card list">
        {teamNames(d).map((t) => (
          <div key={t} className="row g12" style={{ padding: "10px 16px" }}>
            <strong className="sb grow">{t}</strong>
            <span className="t-xs muted">{d.users.filter((u) => u.teams?.includes(t)).length}명</span>
            <Button variant="outline" size="s" onClick={() => { const err = removeTeam(t); if (err) toast(err, "error"); }}>삭제</Button>
          </div>
        ))}
      </div>
      <Note>교사에게 팀을 배정하려면 교사 목록의 '수정'에서 고르세요. 배정된 교사가 있는 팀은 삭제할 수 없습니다.</Note>
    </Modal>
  );
}

/** 교사 목록의 '담당 반 · 팀' 칸: 맡은 반과 팀 태그를 함께 보인다. 둘 다 없을 때만 미배정 */
function DutyCell({ u }: { u: User }) {
  const d = useData();
  const cls = d.assignments.some((a) => a.userId === u.id) ? teacherDuty(d, u, false).replace(/^부장교사 · /, "") : "";
  const teams = u.teams ?? [];
  if (!cls && !teams.length) return <>{u.roles.includes("head") ? "-" : "미배정"}</>;
  return <span className="col g4">{cls && <span>{cls}</span>}{teams.length > 0 && <span className="row g4 wrap" style={{ minWidth: 128 }}>{teams.map((t) => <Badge key={t} tone="success">{t}</Badge>)}</span>}</span>;
}

function TeacherForm({ user, onClose, onTemp }: { user: User | null; onClose: () => void; onTemp: (id: string, pw: string) => void }) {
  const [name, setName] = useState(user?.name ?? "");
  const [loginId, setLoginId] = useState(user?.loginId ?? "");
  const [group, setGroup] = useState(String(user?.group ?? 1));
  const [head, setHead] = useState(user?.roles.includes("head") ?? false);
  const [birth, setBirth] = useState(fmtBirth(user?.birthDate));
  const [lunar, setLunar] = useState(!!user?.birthLunar);
  const teamList = teamNames(useData());
  const [teams, setTeams] = useState<string[]>(user?.teams ?? []);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const birthDate = parseTeacherBirth(birth, lunar);
  const save = async () => {
    if (birth.trim() && !birthDate) return setErr("생년월일을 1980.03.07처럼 적어 주세요.");
    if (!name.trim() || !/^[a-z0-9_]{4,20}$/.test(loginId)) return setErr("이름과 아이디(영문 소문자·숫자·밑줄 4~20자)를 확인해 주세요.");
    const keep = (user?.roles ?? []).filter((r) => r !== "teacher" && r !== "head");
    const roles: Role[] = [...keep, ...(head ? (["head"] as Role[]) : (["teacher"] as Role[]))];
    setBusy(true);
    const r = await upsertUser({ id: user?.id, name: name.trim(), loginId, group: Number(group) as 1 | 2, roles, birthDate, birthLunar: !!birthDate && lunar, teams: teamList.filter((t) => teams.includes(t)) });
    setBusy(false);
    if (typeof r === "string") return setErr(r);
    toast(user ? "교사 정보를 수정했습니다." : "교사를 등록했습니다.");
    onClose();
    if (r) onTemp(loginId, r.tempPassword);
  };
  return (
    <Modal title={user ? "교사 정보 수정" : "교사 등록"} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button disabled={busy} onClick={save}>{busy ? "저장 중…" : "저장"}</Button></>}>
      <div className="field"><label>이름</label><div className="input m"><input value={name} onChange={(e) => setName(e.target.value)} aria-label="이름" /></div></div>
      <div className="field"><label>아이디</label><div className="input m"><input value={loginId} onChange={(e) => setLoginId(e.target.value.toLowerCase())} placeholder="teacher_hong01" aria-label="아이디" /></div></div>
      <div className="grid cols-2" style={{ gap: 12 }}>
        <div className="field"><label>소속</label><SelectBox label="소속" value={group} onChange={setGroup}>{GROUPS.map((x) => <option key={x} value={x}>{x}부</option>)}</SelectBox></div>
        <div className="field"><label>구분</label><SelectBox label="구분" value={head ? "head" : "teacher"} onChange={(v) => setHead(v === "head")}><option value="teacher">교사</option><option value="head">부장교사</option></SelectBox></div>
      </div>
      <BirthField birth={birth} lunar={lunar} setBirth={setBirth} setLunar={setLunar} />
      <div className="field"><label>팀 <span className="muted" style={{ fontWeight: 400 }}>· 여러 개 고를 수 있습니다</span></label>
        <div className="row g8 wrap">
          {teamList.map((t) => { const on = teams.includes(t); return <button key={t} type="button" className={`chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => setTeams((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}>{t}</button>; })}
        </div>
      </div>
      {!user && <Note>등록하면 임시 비밀번호가 발급되고, 첫 로그인 때 비밀번호를 변경해야 합니다. 담당 반은 그룹·반 관리에서 배정합니다.</Note>}
      {err && <p className="c-error t-xs sb" role="alert">{err}</p>}
    </Modal>
  );
}


// ───────── 교사 일괄 등록 (CSV) ─────────
type TeacherRow = {
  line: number; name: string; loginId: string; group: 1 | 2 | null; head: boolean; classId: string | null; kind: "담임" | "보조"; birthDate: string | null; birthLunar: boolean; teams: string[]; error: string | null;
  user: User | null; // 이미 있는 교사면 그 계정 (채운 칸만 덮어쓴다)
  patch: Partial<Pick<User, "group" | "roles" | "birthDate" | "birthLunar" | "teams">>;
  moveClass: boolean; // 담당 반·담당 구분을 바꿔야 하는지
  changes: string[];
  note: string;
};
const TEACHER_TEMPLATE = [
  ["이름", "아이디", "소속", "구분", "담당 반", "담당 구분", "생년월일", "양력/음력", "팀"],
  // 담당 반은 '4세 1반'처럼 적는다. '4-1'만 적으면 Excel이 날짜(4월 1일)로 바꿔 버린다.
  ["홍길동", "hong_gd01", "1부", "교사", deptClassShort(GRADES[0], 1), "담임", "1985.03.07", "양력", "예배팀"],
  ["김보조", "kim_bj02", "1부", "교사", deptClassShort(GRADES[1] ?? GRADES[0], 1), "보조", "1978.11.21", "음력", ""],
  ["박부장", "park_bj03", "1부", "부장교사", "", "", "", "", "행정팀/기획팀"],
];

/** 아이디(없으면 이름)로 이미 있는 교사를 찾으면 채운 칸만 덮어쓰고, 없으면 새로 등록한다. 빈 칸은 기존 정보를 유지한다. */
function parseTeacherRows(d: Data, me: User, all: string[][]): TeacherRow[] {
  const seen = new Set<string>();
  const homeroomTaken = new Map<string, { id: string; name: string }>(); // 반 → 담임 (기존 + 파일 안)
  for (const a of d.assignments.filter((x) => x.kind === "담임")) homeroomTaken.set(a.classId, { id: a.userId, name: d.users.find((u) => u.id === a.userId)?.name ?? "기존 교사" });
  // 첫 줄 제목으로 칸을 찾는다. 제목이 없으면 양식의 순서대로 읽는다
  const header = (all[0] ?? []).map((h) => (h ?? "").trim());
  const titled = header.some((h) => /^이름/.test(h));
  const at = (cols: string[], re: RegExp, pos: number) => { const i = titled ? header.findIndex((h) => re.test(h)) : pos; return i >= 0 ? cols[i] ?? "" : ""; };
  const staff = d.users.filter((u) => u.roles.includes("teacher") || u.roles.includes("head"));
  return all.slice(1)
    .map((cols, i) => ({ cols: cols.map((c) => (c ?? "").trim()), line: i + 2 }))
    .filter(({ cols }) => cols.some(Boolean))
    .map(({ cols, line }) => {
      const name = at(cols, /^이름/, 0), id = at(cols, /아이디/, 1).toLowerCase(), g = at(cols, /소속|^부$/, 2), role = at(cols, /^구분/, 3);
      let cls = at(cols, /담당\s*반|^반$/, 4);
      const kindText = at(cols, /담당\s*구분/, 5), birthText = at(cols, /생년월일|생일/, 6), lunarText = at(cols, /양력|음력/, 7), teamText = at(cols, /팀/, 8);
      // '행정팀/예배팀'처럼 여러 팀을 적을 수 있다. '행정'만 적어도 행정팀으로 읽는다
      const teamAsked = teamText.split(/[,/·;\s]+/).filter(Boolean).map((t) => teamNames(d).find((x) => x === t || x === `${t}팀`) ?? `?${t}`);
      const badTeam = teamAsked.find((t) => t.startsWith("?"));
      const named = staff.filter((u) => u.name === name);
      const byId = id ? d.users.find((u) => u.loginId === id) : undefined;
      const user = byId ?? (!id && named.length === 1 ? named[0] : null);
      const teams = teamText ? teamNames(d).filter((t) => teamAsked.includes(t)) : user?.teams ?? [];
      const mine = user ? d.assignments.find((a) => a.userId === user.id) : undefined;
      const loginId = user?.loginId ?? id;
      const gn = Number(g.replace(/[^0-9]/g, ""));
      const group = g ? GROUPS.find((x) => x === gn) ?? null : user?.group ?? null;
      const wasHead = !!user?.roles.includes("head");
      const head = role ? /부장/.test(role) : wasHead;
      const kind: "담임" | "보조" = kindText ? (/보조/.test(kindText) ? "보조" : "담임") : cls && !mine ? "담임" : mine?.kind ?? "담임";
      const birthLunar = lunarText ? /음/.test(lunarText) : !!user?.birthLunar;
      const birthDate = birthText ? parseTeacherBirth(birthText, birthLunar) : user?.birthDate ?? null;
      let classId: string | null = null;
      let error: string | null = null;
      // Excel이 '4-1'을 날짜로 바꿔 저장한 경우(2026-04-01, 4월 1일)도 나이-반으로 읽는다
      const dateLike = cls.match(/^\d{4}[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/);
      if (dateLike) cls = `${Number(dateLike[1])}-${Number(dateLike[2])}반`;
      if (!name && !user) error = "이름이 없습니다";
      else if (!id && named.length > 1) error = "같은 이름의 교사가 여러 명입니다. 아이디를 적어 주세요";
      else if (!user && !/^[a-z0-9_]{4,20}$/.test(loginId)) error = id ? "아이디는 영문 소문자·숫자·밑줄 4~20자" : "등록된 교사가 아닙니다. 새로 등록하려면 아이디를 적어 주세요";
      else if (seen.has(loginId)) error = "파일 안에 같은 교사가 두 번 있습니다";
      else if (user && !staff.includes(user)) error = "교사가 아닌 계정의 아이디입니다";
      else if (user && name && user.name !== name) error = `이 아이디는 ${user.name} 교사가 쓰고 있습니다. 이름과 아이디를 확인해 주세요`;
      else if (user && !canManageAccount(me, user)) error = "이 계정을 변경할 권한이 없습니다";
      else if (!group) error = `소속은 ${GROUPS.map((x) => `${x}부`).join(" 또는 ")}로 적어 주세요`;
      else if (user && role && !/부장|교사/.test(role)) error = "구분은 교사 또는 부장교사로 적어 주세요";
      else if (user && head !== wasHead && !me.roles.includes("super")) error = "교사·부장교사 구분은 최고 관리자만 바꿀 수 있습니다";
      else if (birthText && !birthDate) error = "생년월일은 1980.03.07처럼 적어 주세요";
      else if (lunarText && !/[양음]/.test(lunarText)) error = "양력/음력 칸은 양력 또는 음력으로 적어 주세요";
      else if (badTeam) error = `'${badTeam.slice(1)}' 팀이 없습니다. '팀 관리'에서 먼저 추가해 주세요`;
      else if (!head && (cls || (kindText && mine))) {
        // "4세 1반"이면 소속 부의 반, "2부 4세 1반"처럼 부를 적으면 그 부의 반
        const gm = cls.match(/([12])\s*부/);
        const cg = gm ? Number(gm[1]) : group;
        const text = gm ? cls.replace(gm[0], "") : cls;
        const rest = parseClassText(text);
        const c = !cls ? d.classes.find((x) => x.id === mine!.classId) : /새친구/.test(cls) ? d.classes.find((x) => x.group === cg && x.grade === 0) : classByName(d.classes, cg, text) ?? (rest ? d.classes.find((x) => x.group === cg && x.grade === rest.grade && x.no === rest.no) : undefined);
        const taken = c && homeroomTaken.get(c.id);
        if (cg !== group) error = "소속된 부의 반만 맡을 수 있습니다";
        else if (!c) error = `${cg}부에 '${cls}' 반이 없습니다`;
        else if (kind === "담임" && taken && taken.id !== user?.id) error = `${classShort(c)}에 이미 담임(${taken.name})이 있습니다. '보조'로 적어 주세요`;
        else {
          classId = c.id;
          if (kind === "담임") homeroomTaken.set(c.id, { id: user?.id ?? loginId, name: name || user!.name });
        }
      }
      if (loginId) seen.add(loginId);
      const patch: TeacherRow["patch"] = {};
      const changes: string[] = [];
      if (user) {
        if (group !== user.group) { patch.group = group; changes.push("소속"); }
        if (head !== wasHead) { patch.roles = [...user.roles.filter((x) => x !== "teacher" && x !== "head"), head ? "head" : "teacher"]; changes.push("구분"); }
        if (birthDate !== (user.birthDate ?? null) || (birthDate && birthLunar !== !!user.birthLunar)) { patch.birthDate = birthDate; patch.birthLunar = !!birthDate && birthLunar; changes.push("생년월일"); }
        if (teams.join() !== teamNames(d).filter((t) => user.teams?.includes(t)).join()) { patch.teams = teams; changes.push("팀"); }
      }
      const moveClass = !!classId && (mine?.classId !== classId || mine.kind !== kind);
      if (user && moveClass) changes.push("담당 반");
      const note = !user && !error && named.length ? "같은 이름의 교사가 이미 있습니다. 새 계정으로 추가됩니다" : "";
      return { line, name: name || user?.name || "", loginId, group, head, classId: classId ?? (error ? null : mine?.classId ?? null), kind, birthDate, birthLunar: !!birthDate && birthLunar, teams, error, user, patch, moveClass, changes, note };
    });
}

function TeacherImportModal({ rows, onClose }: { rows: TeacherRow[]; onClose: () => void }) {
  const d = useData();
  // 바뀌는 것이 없는 줄은 저장하지 않는다
  const ok = rows.filter((r) => !r.error && (!r.user || r.changes.length > 0));
  const bad = rows.filter((r) => r.error).length;
  const same = rows.length - ok.length - bad;
  const fresh = ok.filter((r) => !r.user).length;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<{ created: { name: string; loginId: string; pw: string }[]; updated: string[]; failed: { name: string; reason: string }[] } | null>(null);
  const run = async () => {
    setBusy(true);
    const created: { name: string; loginId: string; pw: string }[] = [];
    const updated: string[] = [];
    const failed: { name: string; reason: string }[] = [];
    // 담당 반 배정. 다른 반(또는 다른 구분)을 맡고 있었으면 그 배정을 풀고 옮긴다
    const assign = (userId: string, r: TeacherRow): string | null => {
      const of = (classId: string, kind: "담임" | "보조") => getData().assignments.filter((a) => a.classId === classId && a.kind === kind).map((a) => a.userId);
      for (const a of getData().assignments.filter((x) => x.userId === userId)) setAssignment(a.classId, a.kind, of(a.classId, a.kind).filter((x) => x !== userId));
      return setAssignment(r.classId!, r.kind, r.kind === "담임" ? [userId] : [...of(r.classId!, r.kind), userId]);
    };
    for (const r of ok) {
      if (r.user) {
        const cur = getData().users.find((x) => x.id === r.user!.id);
        const err = !cur ? "계정을 찾지 못했습니다" : (Object.keys(r.patch).length ? await upsertUser({ id: cur.id, name: cur.name, loginId: cur.loginId, group: cur.group, roles: cur.roles, ...r.patch }) : null) ?? (r.moveClass ? assign(cur.id, r) : null);
        if (typeof err === "string") failed.push({ name: r.name, reason: err });
        else updated.push(`${r.name} (${r.changes.join(", ")})`);
        setDone((n) => n + 1);
        continue;
      }
      const res = await upsertUser({ name: r.name, loginId: r.loginId, group: r.group, roles: [r.head ? "head" : "teacher"], birthDate: r.birthDate, birthLunar: r.birthLunar, teams: r.teams });
      if (typeof res === "string" || !res) failed.push({ name: r.name, reason: typeof res === "string" ? res : "알 수 없는 오류" });
      else {
        created.push({ name: r.name, loginId: r.loginId, pw: res.tempPassword });
        const u = getData().users.find((x) => x.loginId === r.loginId);
        const err = u && r.classId ? assign(u.id, r) : null;
        if (err) failed.push({ name: r.name, reason: `계정은 등록했고 반 배정은 못 했습니다. ${err}` });
      }
      setDone((n) => n + 1);
    }
    setBusy(false);
    setResult({ created, updated, failed });
  };
  const samePw = result && result.created.length > 0 && result.created.every((c) => c.pw === result.created[0].pw) ? result.created[0].pw : null;
  if (result)
    return (
      <Modal title="교사 일괄 등록 결과" onClose={onClose} wide footer={<>
        {result.created.length > 0 && <Button variant="outline" onClick={() => download(`교사_계정_${new Date().toISOString().slice(0, 10)}.csv`, toCSV([["이름", "아이디", "임시 비밀번호"], ...result.created.map((c) => [c.name, c.loginId, c.pw])]))}><Icon name="download" size={14} />계정 목록 받기</Button>}
        <Button onClick={onClose}>확인</Button>
      </>}>
        <div className="row g8"><Badge tone="success">새로 등록 {result.created.length}명</Badge><Badge tone="info">덮어쓰기 {result.updated.length}명</Badge>{result.failed.length > 0 && <Badge tone="error">실패 {result.failed.length}명</Badge>}</div>
        {samePw && <div className="card pad row between"><span className="muted">임시 비밀번호 (모든 계정 공통)</span><strong className="t-lg b num">{samePw}</strong></div>}
        {result.failed.length > 0 && <ul className="col g4 t-xs c-error" style={{ margin: 0, paddingLeft: 18 }}>{result.failed.map((f) => <li key={f.name}>{f.name}: {f.reason}</li>)}</ul>}
        {result.updated.length > 0 && <p className="t-xs muted">바뀐 교사: {result.updated.join(", ")}</p>}
        {result.created.length > 0 && <Note>새로 등록한 교사는 첫 로그인 때 비밀번호를 바꿔야 합니다. {samePw ? "" : "계정마다 임시 비밀번호가 다르니 '계정 목록 받기'로 받아 전달해 주세요. "}담당 반을 적은 교사는 그 반에 바로 배정했습니다.</Note>}
      </Modal>
    );
  return (
    <Modal title="교사 일괄 등록" onClose={() => !busy && onClose()} wide footer={<>
      <Button variant="outline" disabled={busy} onClick={onClose}>취소</Button>
      <Button disabled={busy || !ok.length} onClick={run}>{busy ? `저장 중… ${done}/${ok.length}` : `${ok.length}명 저장`}</Button>
    </>}>
      <div className="row g8"><Badge tone="success">새로 등록 {fresh}명</Badge><Badge tone="info">덮어쓰기 {ok.length - fresh}명</Badge>{same > 0 && <Badge>그대로 {same}명</Badge>}{bad > 0 && <Badge tone="error">확인 필요 {bad}명 (저장 안 함)</Badge>}</div>
      <div className="tablewrap" style={{ maxHeight: 360, overflow: "auto" }}>
        <table className="tbl">
          <thead><tr><th>줄</th><th>이름</th><th>확인</th><th>아이디</th><th>소속</th><th>구분</th><th>담당 반</th><th>팀</th><th>생년월일</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const c = r.classId ? d.classes.find((x) => x.id === r.classId) : undefined;
              return (
                <tr key={r.line}>
                  <td className="muted num">{r.line}</td>
                  <td className="sb">{r.name || "-"}</td>
                  <td style={{ minWidth: 150, whiteSpace: "normal" }}>{r.error ? <span className="t-xs c-error">{r.error}</span> : !r.user ? <span className="col g4"><span><Badge tone="success">새로 등록</Badge></span>{r.note && <span className="t-xs c-error">{r.note}</span>}</span> : r.changes.length ? <span className="col g4"><span><Badge tone="info">덮어쓰기</Badge></span><span className="t-xs muted">{r.changes.join(", ")}</span></span> : <span className="t-xs muted">바뀌는 것 없음</span>}</td>
                  <td className="muted">{r.loginId || "-"}</td>
                  <td>{r.group ? `${r.group}부` : "-"}</td>
                  <td>{r.head ? "부장교사" : "교사"}</td>
                  <td>{c ? `${classShort(c)} ${r.kind}` : "-"}</td>
                  <td>{r.teams.join(", ") || "-"}</td>
                  <td className="num">{r.birthDate ? `${fmtBirth(r.birthDate)}${r.birthLunar ? " 음력" : ""}` : "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>이미 있는 교사는 아이디(비어 있으면 이름)로 찾아 채운 칸만 덮어쓰고, 빈 칸은 기존 정보를 그대로 둡니다. '확인 필요' 줄은 저장하지 않습니다. 파일을 고쳐 다시 올리면 됩니다. 새 계정은 첫 로그인 때 비밀번호를 바꿔야 하며, 관리자 권한은 등록 후 '관리자 계정 관리'에서 따로 줍니다.</Note>
    </Modal>
  );
}

type RowMenuItem = { icon: string; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean };
/** 자주 쓰지 않는 동작을 담는 ⋯ 더보기 메뉴. 표가 가로 스크롤 영역 안에 있어 잘리지 않도록 화면 기준(fixed)으로 띄운다. */
function RowMenu({ label, items, vertical }: { label: string; items: RowMenuItem[]; vertical?: boolean }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) { if (e.key === "Escape") { setPos(null); btn.current?.focus(); } return; }
      if (e.type === "mousedown" && (pop.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))) return;
      setPos(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    pop.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = btn.current!.getBoundingClientRect();
    const h = items.length * 40 + 12;
    const top = r.bottom + 6 + h > window.innerHeight ? r.top - 6 - h : r.bottom + 6;
    setPos({ top, right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={btn} type="button" className={`more-btn ${vertical ? "vertical" : ""}`} aria-label={label} aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle}>{vertical ? <img src="/icon-more-vertical.svg" alt="" width={13} height={15} /> : <Icon name="more" size={20} stroke={2.6} />}</button>
      {pos && (
        <div ref={pop} className="user-pop row-pop" role="menu" style={{ top: pos.top, right: pos.right }}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? "danger" : ""} disabled={it.disabled} onClick={() => { setPos(null); it.onSelect(); }}><Icon name={it.icon} size={18} />{it.label}</button>
          ))}
        </div>
      )}
    </>
  );
}

export function Teachers() {
  const d = useData();
  const me = useMe()!;
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [role, setRole] = useState("");
  const [edit, setEdit] = useState<User | null | "new">(null);
  const [temp, setTemp] = useState<{ id: string; pw: string } | null>(null);
  const [importRows, setImportRows] = useState<TeacherRow[] | null>(null);
  const [teamsOpen, setTeamsOpen] = useState(false);
  const canDelete = canDeleteAccounts(me);
  const doDelete = async (u: User) => {
    const cls = accountClasses(u.id);
    if (cls.length) return toast(`${u.name} 교사는 담당 반(${cls.join(", ")})이 있어 삭제할 수 없습니다. 그룹·반 관리에서 배정을 해제한 뒤 삭제해 주세요.`, "error");
    const keep = accountRecords(u.id).length > 0;
    if (!window.confirm(`${u.name}(${u.loginId}) 계정을 삭제할까요?\n${keep ? "로그인 계정은 없어지고, 지난 출석·심방노트 기록은 작성자 이름과 함께 남습니다." : "로그인 계정이 완전히 지워집니다."}\n되돌릴 수 없습니다.`)) return;
    const err = await deleteAccount(u.id);
    toast(err ?? `${u.name} 계정을 삭제했습니다.`, err ? "error" : "info");
  };
  const teacherFile = useRef<HTMLInputElement>(null);
  const readTeacherCsv = async (f: File) => {
    if (!/\.csv$/i.test(f.name)) return toast("CSV 파일만 올릴 수 있습니다. Excel에서 '다른 이름으로 저장 → CSV UTF-8'로 저장해 주세요.", "error");
    const rows = parseTeacherRows(d, me, parseCSV(await f.text()));
    if (!rows.length) return toast("등록할 교사가 없습니다. 양식의 둘째 줄부터 적어 주세요.", "error");
    setImportRows(rows);
  };
  const list = d.users
    .filter((u) => u.roles.includes("teacher") || u.roles.includes("head"))
    .filter((u) => (!q.trim() || u.name.includes(q.trim()) || u.loginId.includes(q.trim())) && (!group || String(u.group) === group) && (!role || u.roles.includes(role as Role)))
    .sort((a, b) => (a.group ?? 9) - (b.group ?? 9) || Number(b.roles.includes("head")) - Number(a.roles.includes("head")) || a.name.localeCompare(b.name, "ko"));
  const doReset = async (u: User) => {
    if (!window.confirm(`${u.name}(${u.loginId}) 계정의 비밀번호를 초기화할까요?`)) return;
    const r = await resetPassword(u.id);
    if (typeof r === "string") toast(r, "error");
    else setTemp({ id: u.loginId, pw: r.tempPassword });
  };
  return (
    <Page title="교사·계정 관리" sub="교사 등록, 담당 반 배정, 로그인 계정을 관리합니다">
      <section className="panel">
        <div className="row g8 wrap">
          <div className="input m grow" style={{ minWidth: 220 }}><Icon name="search" size={18} /><input placeholder="교사 이름, 아이디 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="교사 검색" /></div>
          <SelectBox label="그룹" value={group} onChange={setGroup}><option value="">그룹: 전체</option>{GROUPS.map((x) => <option key={x} value={x}>{x}부</option>)}</SelectBox>
          <SelectBox label="역할" value={role} onChange={setRole}><option value="">역할: 전체</option><option value="teacher">교사</option><option value="head">부장교사</option><option value="admin">일반 관리자</option><option value="super">최고 관리자</option></SelectBox>
          <Button variant="secondary" onClick={() => teacherFile.current?.click()}>Excel/CSV 일괄 등록</Button>
          <Button variant="outline" className="btn-line" onClick={() => download("교사_일괄등록_양식.csv", toCSV(TEACHER_TEMPLATE))}><Icon name="download" size={16} />양식 받기</Button>
          <Button variant="outline" className="btn-line" onClick={() => setTeamsOpen(true)}>팀 관리</Button>
          <Button onClick={() => setEdit("new")}><Icon name="plus" size={16} />교사 등록</Button>
          <input ref={teacherFile} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readTeacherCsv(f); e.target.value = ""; }} />
        </div>
        <div className="tablewrap">
          <table className="tbl">
            <thead><tr><th>교사 · 생년월일</th><th>아이디</th><th>소속</th><th>담당 반 · 팀</th><th>역할</th><th>계정</th><th>관리</th></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td><span className="row g8"><Avatar name={u.name} size={28} /><span className="col g2"><strong className="sb">{u.name}</strong>{u.birthDate && <span className="t-xs muted num">{fmtBirth(u.birthDate)} {u.birthLunar ? "음력" : "양력"}</span>}</span></span></td>
                  <td className="muted">{u.loginId}</td>
                  <td>{u.group}부</td>
                  <td><DutyCell u={u} /></td>
                  <td><span className="row g6">
                    <Badge tone="info">{u.roles.includes("head") ? "부장교사" : "교사"}</Badge>
                    {u.roles.includes("super") ? <Badge tone="warning">최고 관리자</Badge> : u.roles.includes("admin") || u.roles.includes("staff") ? <Badge tone="warning">일반 관리자</Badge> : null}
                  </span></td>
                  <td><Badge tone={u.active ? "success" : "neutral"}>{u.active ? "활성" : "비활성"}</Badge>{u.mustChangePassword && <span className="t-xs muted"> 임시 비밀번호</span>}</td>
                  <td><span className="row g6">
                    <Button variant="outline" size="s" disabled={!canManageAccount(me, u)} onClick={() => setEdit(u)}>수정</Button>
                    <Button variant="danger" size="s" disabled={!canResetPassword(me, u)} onClick={() => doReset(u)}>비밀번호 초기화</Button>
                    <RowMenu label={`${u.name} 더보기`} items={[
                      { icon: u.active ? "ban" : "checkCircle", label: u.active ? "비활성화" : "활성화", disabled: !canManageAccount(me, u), onSelect: () => { const e = setUserActive(u.id, !u.active); if (e) toast(e, "error"); } },
                      ...(canDelete ? [{ icon: "trash", label: "삭제", danger: true, disabled: u.roles.includes("owner") || u.id === me.id, onSelect: () => void doDelete(u) }] : []),
                    ]} />
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="empty">조건에 맞는 교사가 없습니다.</p>}
        </div>
        <Note icon="lock">비밀번호를 초기화하면 임시 비밀번호가 발급되며, 다음 로그인 시 변경이 필수입니다. 모든 내역은 감사 로그에 기록됩니다. 최고 관리자 계정은 관리자 계정 관리 화면의 권한 규칙을 따릅니다.</Note>
      </section>
      {edit && <TeacherForm user={edit === "new" ? null : edit} onClose={() => setEdit(null)} onTemp={(id, pw) => setTemp({ id, pw })} />}
      {temp && <TempPasswordModal loginId={temp.id} password={temp.pw} onClose={() => setTemp(null)} />}
      {teamsOpen && <TeamsModal onClose={() => setTeamsOpen(false)} />}
      {importRows && <TeacherImportModal rows={importRows} onClose={() => setImportRows(null)} />}
    </Page>
  );
}

