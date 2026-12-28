import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addDays, addMonths, dayTitle, eventsBetween, eventsOn, firstPick, monthOf, monthTitle, timeText, weekDays, weekStart } from "../lib/calendar";
import { todayISO } from "../lib/date";
import { refreshEvents, useData } from "../lib/store";
import { Button, Icon, Seg, Sheet } from "../ui";
import { EventInfo, EventRow, EventTag, MonthDots, PeriodNav, useSwipe } from "../ui/CalendarParts";
import { AppBar, HEAD_TABS, Phone, TEACHER_TABS } from "./Shell";

/** 홈 화면의 '이번 주 일정' 카드 */
export function WeekEvents({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  useEffect(() => { void refreshEvents(); }, []);
  const today = todayISO();
  const list = eventsBetween(d, today, addDays(weekStart(today), 6));
  return (
    <>
      <div className="row between">
        <h2 className="t-base b">이번 주 일정</h2>
        <Link to={`${base}/calendar`} className="row g4 sb c-primary hit">캘린더 보기<Icon name="right" size={14} /></Link>
      </div>
      <div className="card list">
        {list.length === 0 && <p className="muted" style={{ textAlign: "center", padding: 16 }}>이번 주에 남은 일정이 없습니다.</p>}
        {list.slice(0, 3).map((e) => {
          const day = e.startDate < today ? today : e.startDate;
          return (
            <Link key={e.id} to={`${base}/calendar?event=${e.id}`} className="ev-home">
              <span className="ev-home-day">{day === today ? "오늘" : dayTitle(day).replace(/^\d+월 /, "")}</span>
              <span className="col g2 grow" style={{ minWidth: 0 }}>
                <strong className="sb ellipsis">{e.title}</strong>
                <span className="t-xs muted ellipsis">{timeText(e)}{e.place ? ` · ${e.place}` : ""}</span>
              </span>
              <EventTag id={e.category} />
            </Link>
          );
        })}
        {list.length > 3 && <Link to={`${base}/calendar`} className="ev-home muted" style={{ justifyContent: "center" }}>외 {list.length - 3}개 더 보기</Link>}
      </div>
    </>
  );
}

export function TeacherCalendar({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<"month" | "week">("month");
  const [picked, setPicked] = useState(() => d.events?.find((e) => e.id === params.get("event"))?.startDate ?? todayISO());
  const [month, setMonth] = useState(monthOf(picked));
  const [openId, setOpenId] = useState<string | null>(params.get("event"));
  useEffect(() => { void refreshEvents(); }, []);
  const open = d.events?.find((e) => e.id === openId);
  const pick = (day: string) => { setPicked(day); setMonth(monthOf(day)); };
  const moveMonth = (n: 1 | -1) => pick(firstPick(addMonths(month, n)));
  const moveWeek = (n: 1 | -1) => pick(addDays(weekStart(picked), n * 7));
  const swipeWeek = useSwipe(moveWeek);
  const days = weekDays(picked);
  const today = todayISO();
  const close = () => { setOpenId(null); if (params.has("event")) setParams({}, { replace: true }); };
  const list = eventsOn(d, picked);
  return (
    <Phone tabs={base === "/t" ? TEACHER_TABS : HEAD_TABS}>
      <AppBar back title="캘린더" />
      <div className="mbody">
        <Seg value={view} options={[["month", "월"], ["week", "주"]] as const} onChange={setView} />
        {view === "month" ? (
          <>
            <PeriodNav title={monthTitle(month)} unit="달" onMove={moveMonth} onToday={() => pick(today)} />
            <MonthDots d={d} month={month} picked={picked} onPick={pick} onMonth={moveMonth} />
            <h2 className="t-base b">{dayTitle(picked)}</h2>
            <div className="card list">
              {list.length === 0 && <p className="muted" style={{ textAlign: "center", padding: 20 }}>일정이 없습니다.</p>}
              {list.map((e) => <EventRow key={e.id} e={e} onOpen={() => setOpenId(e.id)} />)}
            </div>
          </>
        ) : (
          <>
            <PeriodNav title={`${dayTitle(days[0]).replace(/ \(.\)/, "")} ~ ${dayTitle(days[6]).replace(/ \(.\)/, "")}`} unit="주" onMove={moveWeek} onToday={() => pick(today)} />
            <div className="col g10" {...swipeWeek}>
              {days.map((day) => {
                const evs = eventsOn(d, day);
                return (
                  <section key={day} className={`card cal-wk ${day === today ? "today" : ""}`}>
                    <h3>{dayTitle(day)}{day === today && <span className="t-xs c-primary"> 오늘</span>}</h3>
                    {evs.length === 0 ? <span className="t-xs muted">일정 없음</span> : evs.map((e) => <EventRow key={e.id} e={e} onOpen={() => setOpenId(e.id)} />)}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
      {open && (
        <Sheet onClose={close}>
          <EventInfo e={open}><Button variant="outline" size="l" block onClick={close}>닫기</Button></EventInfo>
        </Sheet>
      )}
    </Phone>
  );
}
