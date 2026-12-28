import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, addMonths, DEFAULT_TAG, dayTitle, diffDays, EVENT_MEMO_MAX, EVENT_TAGS, EVENT_TITLE_MAX, eventsBetween, eventsOn, firstPick, fmtHM, hourLater, layoutWeek, monthOf, monthTitle, monthWeeks, periodText, tagOf, timeText, TIMES } from "../lib/calendar";
import { todayISO, ym } from "../lib/date";
import { toast } from "../lib/remote";
import { deleteEvent, pushEvent, refreshEvents, restoreEvent, saveEvent, useData, useMe, type EventInput } from "../lib/store";
import { isStaffOnly, type CalendarEvent } from "../lib/types";
import { Button, Icon, Modal, Sheet, Switch, useEscape } from "../ui";
import { EventInfo, EventRow, MonthDots, PeriodNav } from "../ui/CalendarParts";
import { Page } from "./AdminApp";

const LANES = 3;
type Rect = { left: number; top: number; right: number; bottom: number };
type Editing = { id?: string; init: EventInput; at?: Rect };

const blank = (from: string, to = from): EventInput => ({ title: "", category: DEFAULT_TAG, place: null, memo: null, startDate: from, endDate: to, startTime: null, endTime: null });
const toInput = ({ title, category, place, memo, startDate, endDate, startTime, endTime }: CalendarEvent): EventInput => ({ title, category, place, memo, startDate, endDate, startTime, endTime });

/** 넓은 화면(PC)인지. 관리자 화면의 모바일 기준(860px)과 같다 */
function useWide() {
  const q = "(min-width: 861px)";
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const h = () => setWide(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);
  return wide;
}

export function Calendar() {
  const d = useData();
  const canEdit = !isStaffOnly(useMe()!);
  const wide = useWide();
  const today = todayISO();
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(monthOf(today));
  const [edit, setEdit] = useState<Editing | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [dayList, setDayList] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; ev: CalendarEvent } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => { void refreshEvents(); }, []);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  const pick = (day: string) => { setPicked(day); setMonth(monthOf(day)); };
  const move = (n: 1 | -1) => pick(firstPick(addMonths(month, n)));
  const openEvent = (e: CalendarEvent, at?: Rect) => {
    setDayList(null);
    if (canEdit) setEdit({ id: e.id, init: toInput(e), at });
    else setView(e.id);
  };
  const change = async (before: CalendarEvent, startDate: string, endDate: string) => {
    const r = await saveEvent({ ...toInput(before), startDate, endDate }, before.id);
    if (typeof r === "string") return toast(r, "error");
    setUndo({ text: `'${before.title}' 일정을 ${periodText(r)}로 바꿨습니다.`, ev: before });
  };
  const viewing = d.events?.find((e) => e.id === view);

  return (
    <Page title="캘린더" week={false} sub={canEdit ? "일정을 등록하면 모든 교사 앱에 보입니다" : "영아부 일정을 봅니다"}>
      {wide ? (
        <section className="panel cal-panel">
          <div className="row g8 wrap">
            <button type="button" className="icon-btn soft" aria-label="이전 달" onClick={() => move(-1)}><Icon name="left" size={16} /></button>
            <strong className="t-lg b" aria-live="polite" style={{ minWidth: 120, textAlign: "center" }}>{monthTitle(month)}</strong>
            <button type="button" className="icon-btn soft" aria-label="다음 달" onClick={() => move(1)}><Icon name="right" size={16} /></button>
            <Button size="s" variant="outline" onClick={() => pick(today)}>오늘</Button>
            <span className="grow" />
            {canEdit && <span className="t-xs muted">날짜를 누르면 바로 등록, 일정을 끌면 날짜가 바뀝니다</span>}
            {canEdit && <Button onClick={(e) => setEdit({ init: blank(monthOf(today) === month ? today : `${month}-01`), at: e.currentTarget.getBoundingClientRect() })}><Icon name="plus" size={16} />일정 추가</Button>}
          </div>
          <MonthGrid month={month} canEdit={canEdit} editing={edit} onCreate={(from, to, at) => setEdit({ init: blank(from, to), at })} onOpen={openEvent} onMore={setDayList} onChange={change} />
        </section>
      ) : (
        <div className="col g16 cal-mobile">
          <PeriodNav title={monthTitle(month)} unit="달" onMove={move} onToday={() => pick(today)} />
          <MonthDots d={d} month={month} picked={picked} onPick={pick} onMonth={move} />
          <h2 className="t-base b">{dayTitle(picked)}</h2>
          {canEdit && <QuickAdd day={picked} onAdded={setFresh} />}
          <div className="card list">
            {eventsOn(d, picked).length === 0 && <p className="muted" style={{ textAlign: "center", padding: 20 }}>일정이 없습니다.</p>}
            {eventsOn(d, picked).map((e) => <EventRow key={e.id} e={e} onOpen={() => openEvent(e)} hint={canEdit && e.id === fresh ? "눌러서 시간·태그·장소 넣기" : undefined} />)}
          </div>
        </div>
      )}
      {dayList && (
        <Modal title={dayTitle(dayList)} onClose={() => setDayList(null)} footer={canEdit && <Button onClick={() => { setEdit({ init: blank(dayList) }); setDayList(null); }}><Icon name="plus" size={16} />일정 추가</Button>}>
          <div className="card list">{eventsOn(d, dayList).map((e) => <EventRow key={e.id} e={e} onOpen={() => openEvent(e)} />)}</div>
        </Modal>
      )}
      {viewing && <Modal title="일정" onClose={() => setView(null)}><EventInfo e={viewing} /></Modal>}
      {edit && (
        <Editor key={`${edit.id ?? "new"}${edit.init.startDate}${edit.init.endDate}`} edit={edit} wide={wide} onClose={() => setEdit(null)}
          onSaved={(e) => pick(e.startDate)}
          onCopy={(init) => setEdit({ init, at: edit.at })}
          onDeleted={(ev) => setUndo({ text: `'${ev.title}' 일정을 지웠습니다.`, ev })} />
      )}
      {undo && (
        <div className="undo-bar" role="status">
          <span>{undo.text}</span>
          <button type="button" onClick={async () => { const u = undo; setUndo(null); const r = await restoreEvent(u.ev); toast(typeof r === "string" ? r : "되돌렸습니다.", typeof r === "string" ? "error" : "info"); }}>되돌리기</button>
        </div>
      )}
    </Page>
  );
}

/** 휴대폰 첫 단계: 제목과 + 버튼만. 나머지는 등록된 일정을 눌러 넣는다 */
function QuickAdd({ day, onAdded }: { day: string; onAdded: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form className="cal-quick" onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      if (!title.trim()) return input.current?.focus();
      setBusy(true);
      const r = await saveEvent({ ...blank(day), title });
      setBusy(false);
      if (typeof r === "string") return toast(r, "error");
      setTitle("");
      onAdded(r.id);
    }}>
      <input ref={input} value={title} maxLength={EVENT_TITLE_MAX} enterKeyHint="done" placeholder="일정 제목" aria-label={`${dayTitle(day)} 일정 제목`} onChange={(e) => setTitle(e.target.value)} />
      <button type="submit" aria-label="추가하기" disabled={busy}><Icon name="plus" size={24} stroke={2.2} /></button>
    </form>
  );
}

type Drag = { kind: "new" | "move" | "start" | "end"; id?: string; from: string; to: string };

function MonthGrid({ month, canEdit, editing, onCreate, onOpen, onMore, onChange }: {
  month: string; canEdit: boolean; editing: Editing | null;
  onCreate: (from: string, to: string, at: Rect) => void; onOpen: (e: CalendarEvent, at: Rect) => void; onMore: (day: string) => void; onChange: (e: CalendarEvent, from: string, to: string) => void;
}) {
  const d = useData();
  const today = todayISO();
  const weeks = monthWeeks(month);
  const [drag, setDrag] = useState<Drag | null>(null);
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const events = eventsBetween(d, weeks[0][0], weeks[weeks.length - 1][6]);
  // 끄는 동안에는 옮겨질 자리에 미리 보여 준다
  const shown = (d.events ?? []).map((e) => (drag?.id === e.id ? { ...e, startDate: drag.from, endDate: drag.to } : e));
  const list = drag?.id ? shown : events;
  const dayAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>("[data-day]")?.dataset.day).find(Boolean);
  const cellRect = (day: string) => root.current!.querySelector(`[data-day="${day}"]`)!.getBoundingClientRect();

  /** 마우스로만 끈다. 손가락은 스크롤과 헷갈리므로 누르기만 받는다 */
  const track = (ev: React.PointerEvent, step: (day: string) => Drag, done: (r: Drag) => void) => {
    moved.current = false;
    if (!canEdit || ev.button !== 0 || ev.pointerType !== "mouse") return;
    const x0 = ev.clientX, y0 = ev.clientY;
    let last: Drag | null = null;
    const onMove = (m: PointerEvent) => {
      if (!moved.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      moved.current = true;
      const day = dayAt(m.clientX, m.clientY);
      if (day) setDrag((last = step(day)));
    };
    const stop = (e: Event) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey);
      setDrag(null);
      if (last && e.type === "pointerup") done(last);
    };
    const onKey = (k: KeyboardEvent) => { if (k.key === "Escape") stop(k); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey);
  };
  const startNew = (ev: React.PointerEvent, day: string) =>
    track(ev, (to) => ({ kind: "new", from: to < day ? to : day, to: to < day ? day : to }), (r) => onCreate(r.from, r.to, cellRect(r.to)));
  const startBar = (ev: React.PointerEvent, e: CalendarEvent, kind: "move" | "start" | "end") => {
    ev.stopPropagation();
    const grab = dayAt(ev.clientX, ev.clientY) ?? e.startDate;
    track(ev, (day) => {
      if (kind === "start") return { kind, id: e.id, from: day > e.endDate ? e.endDate : day, to: e.endDate };
      if (kind === "end") return { kind, id: e.id, from: e.startDate, to: day < e.startDate ? e.startDate : day };
      const n = diffDays(grab, day);
      return { kind, id: e.id, from: addDays(e.startDate, n), to: addDays(e.endDate, n) };
    }, (r) => { if (r.from !== e.startDate || r.to !== e.endDate) onChange(e, r.from, r.to); });
  };
  const inRange = (day: string) =>
    (drag?.kind === "new" && day >= drag.from && day <= drag.to) || (!drag && editing && !editing.id && day >= editing.init.startDate && day <= editing.init.endDate);

  return (
    <div className={`cal-grid ${drag ? "dragging" : ""} ${canEdit ? "can-edit" : ""}`} ref={root}>
      <div className="cal-wd" aria-hidden="true">{["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}</div>
      {weeks.map((week) => {
        const bars = layoutWeek(list, week);
        return (
          <div key={week[0]} className="cal-week">
            {week.map((day, i) => {
              const hidden = bars.filter((b) => b.lane >= LANES && i + 1 >= b.col && i + 1 < b.col + b.span).length;
              return (
                <div key={day} data-day={day} className={`cal-day ${monthOf(day) === month ? "" : "out"} ${i === 0 ? "sun" : ""} ${inRange(day) ? "sel" : ""}`}
                  onPointerDown={(e) => startNew(e, day)}
                  onClick={(e) => { if (canEdit && !moved.current) onCreate(day, day, e.currentTarget.getBoundingClientRect()); }}>
                  {canEdit && <button type="button" className="cal-plus" aria-label={`${dayTitle(day)} 일정 추가`} title="일정 추가"><Icon name="plus" size={16} /></button>}
                  <span className={`cal-num num ${day === today ? "today" : ""}`}>{ym(day).d === 1 ? `${ym(day).m}월 1일` : ym(day).d}</span>
                  {hidden > 0 && <button type="button" className="cal-more" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onMore(day); }}>+{hidden}개 더</button>}
                </div>
              );
            })}
            <div className="cal-bars">
              {bars.filter((b) => b.lane < LANES).map(({ e, lane, col, span, head, tail }) => {
                const t = tagOf(e.category);
                return (
                  <button key={e.id} type="button" className={`cal-bar ${head ? "head" : ""} ${tail ? "tail" : ""} ${drag?.id === e.id ? "moving" : ""}`}
                    style={{ gridColumn: `${col} / span ${span}`, gridRow: lane + 1, background: t.bg, color: t.fg }}
                    title={`${t.label} · ${e.title}\n${periodText(e)} ${timeText(e)}`} aria-label={`${t.label}, ${e.title}, ${periodText(e)}, ${timeText(e)}`}
                    onPointerDown={(ev) => startBar(ev, e, "move")}
                    onClick={(ev) => { if (!moved.current) onOpen(d.events!.find((x) => x.id === e.id)!, ev.currentTarget.getBoundingClientRect()); }}>
                    {canEdit && head && <i className="cal-edge l" onPointerDown={(ev) => startBar(ev, e, "start")} />}
                    <span className="ellipsis">{head && e.startTime ? <small className="num">{e.startTime}</small> : null}{e.title}</span>
                    {canEdit && tail && <i className="cal-edge r" onPointerDown={(ev) => startBar(ev, e, "end")} />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Editor({ edit, wide, onClose, onSaved, onCopy, onDeleted }: { edit: Editing; wide: boolean; onClose: () => void; onSaved: (e: CalendarEvent) => void; onCopy: (init: EventInput) => void; onDeleted: (e: CalendarEvent) => void }) {
  const d = useData();
  const { id, init, at } = edit;
  const [v, setV] = useState(init);
  const [open, setOpen] = useState({ range: init.startDate !== init.endDate, time: !!init.startTime, place: !!init.place, memo: !!init.memo });
  const [notify, setNotify] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<EventInput>) => { setV((x) => ({ ...x, ...p })); setErr(""); };
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  const close = () => { if (!busy && (!dirty || window.confirm("작성 중인 일정을 버릴까요?"))) onClose(); };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const r = await saveEvent(v, id);
    setBusy(false);
    if (typeof r === "string") return setErr(r);
    onSaved(r);
    onClose();
    toast(id ? "일정을 고쳤습니다." : "일정을 등록했습니다.");
    if (notify) void pushEvent(r.id).then((p) => toast(p.message, p.ok ? "info" : "error"));
  };
  const remove = async () => {
    const ev = d.events?.find((e) => e.id === id);
    if (!ev || busy) return;
    setBusy(true);
    const r = await deleteEvent(ev.id);
    setBusy(false);
    if (r) return setErr(r);
    onDeleted(ev);
    onClose();
  };

  const form = (
    <form className="ev-form" onSubmit={(e) => { e.preventDefault(); void save(); }}
      // 한글을 조합하는 중에 누른 Enter 로 저장되지 않게 한다
      onKeyDown={(e) => { if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault(); }}>
      <input className="ev-title" autoFocus={wide || !id} value={v.title} maxLength={EVENT_TITLE_MAX} placeholder={wide ? "제목을 쓰고 Enter" : "일정 제목"} aria-label="일정 제목" onChange={(e) => set({ title: e.target.value })} />
      <div className="ev-tags" role="radiogroup" aria-label="태그">
        {EVENT_TAGS.map((t) => {
          const on = v.category === t.id;
          return <button key={t.id} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} style={on ? { background: t.bg, color: t.fg } : undefined} onClick={() => set({ category: t.id })}>{t.label}</button>;
        })}
      </div>
      <div className="ev-line">
        <Icon name="calendarPlain" size={18} />
        <input type="date" value={v.startDate} aria-label="시작일" required onChange={(e) => { const s = e.target.value; if (s) set({ startDate: s, endDate: open.range ? (v.endDate < s ? s : v.endDate) : s }); }} />
        {open.range ? <>~<input type="date" value={v.endDate} min={v.startDate} aria-label="종료일" required onChange={(e) => e.target.value && set({ endDate: e.target.value })} /><X label="여러 날 취소" onClick={() => { set({ endDate: v.startDate }); setOpen({ ...open, range: false }); }} /></>
          : <button type="button" className="ev-add" onClick={() => { set({ endDate: addDays(v.startDate, 1) }); setOpen({ ...open, range: true }); }}>+ 여러 날</button>}
      </div>
      {open.time && (
        <div className="ev-line">
          <Icon name="clock" size={18} />
          <select value={v.startTime ?? ""} aria-label="시작 시간" onChange={(e) => set({ startTime: e.target.value, endTime: hourLater(e.target.value) })}>{TIMES.map((t) => <option key={t} value={t}>{fmtHM(t)}</option>)}</select>~
          <select value={v.endTime ?? ""} aria-label="종료 시간" onChange={(e) => set({ endTime: e.target.value || null })}><option value="">안 정함</option>{TIMES.filter((t) => v.startDate !== v.endDate || t > (v.startTime ?? "")).map((t) => <option key={t} value={t}>{fmtHM(t)}</option>)}</select>
          <X label="시간 지우기" onClick={() => { set({ startTime: null, endTime: null }); setOpen({ ...open, time: false }); }} />
        </div>
      )}
      {open.place && (
        <div className="ev-line">
          <Icon name="pin" size={18} />
          <input value={v.place ?? ""} maxLength={40} placeholder="장소" aria-label="장소" autoFocus={!init.place} onChange={(e) => set({ place: e.target.value })} />
          <X label="장소 지우기" onClick={() => { set({ place: null }); setOpen({ ...open, place: false }); }} />
        </div>
      )}
      {open.memo && <textarea value={v.memo ?? ""} maxLength={EVENT_MEMO_MAX} rows={4} placeholder="메모 (준비물, 안내 사항, 사이트 주소)" aria-label="메모" autoFocus={!init.memo} onChange={(e) => set({ memo: e.target.value })} />}
      {(!open.time || !open.place || !open.memo) && (
        <div className="row g6 wrap">
          {!open.time && <button type="button" className="ev-add" onClick={() => { set({ startTime: "10:00", endTime: "11:00" }); setOpen({ ...open, time: true }); }}>+ 시간</button>}
          {!open.place && <button type="button" className="ev-add" onClick={() => setOpen({ ...open, place: true })}>+ 장소</button>}
          {!open.memo && <button type="button" className="ev-add" onClick={() => setOpen({ ...open, memo: true })}>+ 메모</button>}
        </div>
      )}
      <div className="row between"><span className="t-xs muted">저장할 때 교사에게 휴대폰 알림 보내기</span><Switch on={notify} onChange={setNotify} label="교사에게 휴대폰 알림 보내기" /></div>
      {err && <p className="t-xs c-error" role="alert">{err}</p>}
      <div className="row g6 ev-foot">
        {id && <Button size="s" className="btn-del" variant="outline" disabled={busy} onClick={remove}><Icon name="trash" size={15} />삭제</Button>}
        {id && <Button size="s" variant="outline" disabled={busy} title="같은 내용으로 날짜만 바꿔 하나 더 만듭니다" onClick={() => { onCopy(v); toast("같은 내용으로 새 일정을 만듭니다. 날짜를 고르고 저장하세요."); }}><Icon name="copy" size={15} />복사</Button>}
        <span className="grow" />
        <Button size="s" variant="outline" disabled={busy} onClick={close}>취소</Button>
        <Button size="s" type="submit" disabled={busy}>저장</Button>
      </div>
    </form>
  );
  if (!wide) return <Sheet onClose={close}>{form}</Sheet>;
  return <Popover at={at} onClose={close} label={id ? "일정 수정" : "일정 등록"}>{form}</Popover>;
}

function X({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="ev-x" aria-label={label} onClick={onClick}><Icon name="x" size={14} /></button>;
}

/** 누른 칸 옆에 뜨는 작은 창. 화면 밖으로 나가지 않게 자리를 맞춘다 */
function Popover({ at, onClose, label, children }: { at?: Rect; onClose: () => void; label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const a = at ?? { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 };
      const left = a.right + 8 + w <= innerWidth - 12 ? a.right + 8 : a.left - 8 - w >= 12 ? a.left - 8 - w : Math.max(12, innerWidth - w - 12);
      el.style.left = `${left}px`;
      el.style.top = `${Math.max(12, Math.min(a.top, innerHeight - h - 12))}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => { ro.disconnect(); window.removeEventListener("resize", place); };
  }, [at]);
  return (
    <div className="ev-pop-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="ev-pop" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}
