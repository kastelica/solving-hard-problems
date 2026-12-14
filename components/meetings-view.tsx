"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { FORMATS, eventWhen, formatWhen } from "@/lib/model";
import type { GeoLevel } from "@/lib/geo";
import { findPlace, matchesScope, placeCatalog, type PlaceChoice } from "@/lib/places";
import { Check, Plus } from "lucide-react";
import { CompactToolbar } from "./compact-toolbar";
import { IdeaEventChip } from "./idea-event-chip";
import { RecordPhoto } from "./problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";

export function MeetingsView() {
  const params = useSearchParams();
  const { data, user, open, toggleRsvp } = useCommunity();
  const [cursor, setCursor] = useState(() => new Date());
  const [mode, setMode] = useState("");
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [placeKey, setPlaceKey] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const eventId = params.get("event");
    if (eventId) open({ type: "meetingDetail", id: Number(eventId) });
  }, [params, open]);
  const place = useMemo(() => findPlace(placeCatalog(data.issues), placeKey, level), [data.issues, placeKey, level]);
  const events = useMemo(() => data.events.filter((event) => eventWhen(event) > new Date(Date.now() - 86400000)), [data]);
  const shown = events.filter((event) => {
    if (mode === "in" && event.online) return false;
    if (mode === "online" && !event.online) return false;
    const issue = data.issues.find((item) => item.id === event.issueId);
    if (issue && !matchesScope(issue, level, place)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [event.title, issue?.title, FORMATS[event.format]].join(" ").toLowerCase().includes(q);
  });
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();

  function chooseLevel(next: "all" | GeoLevel) {
    setLevel(next);
    if (!place || next === "all" || place.level !== next) setPlaceKey("");
  }

  function choosePlace(key: string, choice: PlaceChoice | null) {
    setPlaceKey(key);
    if (choice) setLevel(choice.level);
  }

  return (
    <section className="wrap gatherings">
      <div className="pageHead">
        <div className="pageHeadBar">
          <h1>Meetings</h1>
          <button type="button" className="primary" onClick={() => open({ type: "pick", intent: "meeting" })}>
            <Plus aria-hidden /> Add
          </button>
        </div>
      </div>
      <CompactToolbar
        issues={data.issues}
        level={level}
        onLevel={chooseLevel}
        placeKey={place?.key ?? ""}
        onPlace={choosePlace}
        types={[
          { value: "", label: "All" },
          { value: "in", label: "In person" },
          { value: "online", label: "Online" },
        ]}
        typeValue={mode}
        onType={setMode}
        typeMode="segment"
        typeLabel="Meetings"
        query={query}
        onQuery={setQuery}
        searchLabel="Search meetings"
        countLabel={`${shown.length} ${shown.length === 1 ? "meeting" : "meetings"}`}
      />
      <div className="scheduleGrid">
        <div>
          {shown.map((event) => {
            const when = eventWhen(event);
            const pin = data.locations[`m${event.id}`];
            return (
              <article className="session" key={event.id}>
                <div className="sessionMain">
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
                  <IdeaEventChip postId={event.ideaPostId} />
                </div>
                <RecordPhoto src={event.imageUrl} alt={event.title} credit={formatPhotoCredit(event)} sourceUrl={event.imageSourceUrl} />
                <div>
                  {event.sourceUrl ? <p className="hint">Hosted by {event.organizerName || "the listed organizer"}<br /><a href={event.sourceUrl} target="_blank" rel="noreferrer">Details & registration ↗</a>{event.aiGenerated ? <><br />Listed by SHP AI</> : null}</p> : null}
                  <button type="button" className={user.rsvp.includes(event.id) ? "primary" : "outline"} onClick={() => toggleRsvp(event.id)}>
                    {user.rsvp.includes(event.id) ? <><Check aria-hidden /> {event.sourceKind === "public" ? "Interested" : "Going"}</> : event.sourceKind === "public" ? "Track interest" : "RSVP"}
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
            {"SMTWTFS".split("").map((day, index) => (
              <b key={`${day}-${index}`}>{day}</b>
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
          <a href="/map?kind=0">Find meetings on SHP Map</a>
          <p><a href="/coverage">Request coverage for your area →</a></p>
          <details className="guide">
            <summary>Which format fits?</summary>
            <p>Town halls gather perspectives. Working groups finish a task. Expert panels invite outside knowledge. AI roundtables use a shared brief.</p>
          </details>
        </aside>
      </div>
    </section>
  );
}
