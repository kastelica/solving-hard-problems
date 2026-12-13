"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { FORMATS, eventWhen, formatWhen } from "@/lib/model";
import { Check, Plus } from "lucide-react";
import { PageFrame } from "./filters-panel";

export function MeetingsView() {
  const params = useSearchParams();
  const { data, user, open, toggleRsvp } = useCommunity();
  const [cursor, setCursor] = useState(() => new Date());
  const [mode, setMode] = useState(0);
  useEffect(() => {
    const eventId = params.get("event");
    if (eventId) open({ type: "meetingDetail", id: Number(eventId) });
  }, [params, open]);
  const events = useMemo(() => data.events.filter((event) => eventWhen(event) > new Date(Date.now() - 86400000)), [data]);
  const shown = events.filter((event) => (mode === 0 ? true : mode === 1 ? !event.online : event.online));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();

  return (
    <section className="wrap gatherings">
      <PageFrame
        title="Meetings"
        activeCount={mode === 0 ? 0 : 1}
        action={
          <button type="button" className="primary" onClick={() => open({ type: "pick", intent: "meeting" })}>
            <Plus aria-hidden /> Add
          </button>
        }
        controls={
          <div className="modes">
        {["All", "In person", "Online"].map((label, index) => (
          <button key={label} type="button" className={mode === index ? "on" : ""} onClick={() => setMode(index)}>
            {label} <small>{events.filter((event) => index === 0 || (index === 2 ? event.online : !event.online)).length}</small>
          </button>
        ))}
          </div>
        }
      >
      <div className="scheduleGrid">
        <div>
          {shown.map((event) => {
            const when = eventWhen(event);
            const pin = data.locations[`m${event.id}`];
            return (
              <article className="session" key={event.id}>
                <button type="button" className="sessionTitle" onClick={() => open({ type: "meetingDetail", id: event.id })}>
                  <time>
                    {formatWhen(when, { month: "short" })}
                    <b>{when.getDate()}</b>
                    {formatWhen(when, { weekday: "short" })}
                  </time>
                  <div>
                    <h3>{event.title}</h3>
                    <p>
                      {formatWhen(when, { hour: "numeric", minute: "2-digit", timeZoneName: "short" })} · {event.online ? "Online" : pin?.label || "In person"}
                    </p>
                    <small>
                      {FORMATS[event.format]} · {data.issues.find((issue) => issue.id === event.issueId)?.title}
                    </small>
                  </div>
                </button>
                <div>
                  <button type="button" className={user.rsvp.includes(event.id) ? "primary" : "outline"} onClick={() => toggleRsvp(event.id)}>
                    {user.rsvp.includes(event.id) ? <><Check aria-hidden /> Going</> : "RSVP"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <aside>
          <div className="between">
            <button type="button" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}>‹</button>
            <h3>{cursor.toLocaleString("en-US", { month: "long", year: "numeric" })}</h3>
            <button type="button" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}>›</button>
          </div>
          <div className="month">
            {"SMTWTFS".split("").map((day) => (
              <b key={day}>{day}</b>
            ))}
            {Array.from({ length: first }, (_, index) => (
              <span key={`e${index}`} />
            ))}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1;
              const hit = shown.some((event) => {
                const when = eventWhen(event);
                return when.getFullYear() === year && when.getMonth() === month && when.getDate() === day;
              });
              return (
                <button type="button" key={day} disabled={!hit}>
                  {day}
                  {hit ? <span>●</span> : null}
                </button>
              );
            })}
          </div>
          <p>● In person <span>● Online</span></p>
          <a href="/map?layer=0">Find meetings on the map</a>
          <details className="guide">
            <summary>Which format fits?</summary>
            <p>Town halls gather perspectives. Working groups finish a task. Expert panels invite outside knowledge. AI roundtables use a shared brief.</p>
          </details>
        </aside>
      </div>
      </PageFrame>
    </section>
  );
}
