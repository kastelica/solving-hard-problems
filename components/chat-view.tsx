"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCommunity } from "@/lib/store";
import { MESSAGE_TYPES, PROMPTS, clip, roomPosts } from "@/lib/model";
import { geoBadge, matchesGeo, type GeoLevel } from "@/lib/geo";
import { Star } from "lucide-react";
import { PageFrame } from "./filters-panel";
import { GeoLevelPills, GeoPlaceSelect } from "./geo-filters";
import { MiniMap } from "./mini-map";
import type { MessageType } from "@/lib/types";

export function ChatView() {
  const params = useSearchParams();
  const { data, user, open, addPost, togglePin, toggleStar, toggleResolved, seeRoom } = useCommunity();
  const [room, setRoom] = useState(Number(params.get("room") ?? 1));
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [geoPlace, setGeoPlace] = useState("");
  const [near, setNear] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"Rooms" | "Talk" | "Notes">("Talk");
  const [text, setText] = useState("");
  const [type, setType] = useState<MessageType>("Message");
  const [place, setPlace] = useState("");
  const issue = data.issues.find((item) => item.id === room) ?? data.issues[0];
  const pin = issue ? data.locations[`p${issue.id}`] : undefined;
  const messages = issue ? roomPosts(data, issue.id) : [];
  const rooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.issues.filter((item) => {
      if (!matchesGeo(item, level, geoPlace, near)) return false;
      if (!q) return true;
      return [item.title, item.question, item.city, item.state, item.country, data.locations[`p${item.id}`]?.label ?? ""].join(" ").toLowerCase().includes(q);
    });
  }, [data, level, geoPlace, near, query]);
  useEffect(() => {
    if (rooms.some((item) => item.id === room)) return;
    if (rooms[0]) setRoom(rooms[0].id);
  }, [rooms, room]);

  function send(event: FormEvent) {
    event.preventDefault();
    if (!issue || !text.trim()) return;
    const chosen = place ? data.locations[place] : undefined;
    addPost({
      issueId: issue.id,
      body: text.trim(),
      type,
      kind: type === "Question" ? 0 : type === "Evidence" ? 1 : type === "Concern" ? 2 : type === "Action" ? 4 : 0,
      placeId: chosen?.id ?? null,
      placeLabel: chosen?.label ?? null,
    });
    setText("");
    setTab("Talk");
  }

  if (!issue) return null;
  const where = [geoBadge(issue), pin?.label || issue.placeLabel].filter(Boolean).join(" · ");

  return (
    <section className="wrap commons" data-view={tab}>
      <PageFrame
        title="Chat"
        activeCount={Number(level !== "all" || near) + Number(Boolean(geoPlace)) + Number(Boolean(query.trim()))}
        action={
          <button type="button" className="outline" onClick={() => open({ type: "help" })}>
            Help
          </button>
        }
        controls={
          <>
            <div className="geoFilterRow">
              <GeoLevelPills
                level={level}
                near={near}
                onNear={setNear}
                onLevel={(value) => {
                  setLevel(value);
                  setGeoPlace("");
                }}
              />
              <GeoPlaceSelect issues={data.issues} level={near ? "city" : level} place={geoPlace} onPlace={setGeoPlace} />
            </div>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search rooms and messages" aria-label="Search rooms and messages" />
          </>
        }
      >
        <div className="chatTabs" role="tablist">
          {(["Rooms", "Talk", "Notes"] as const).map((item) => (
            <button key={item} type="button" className={tab === item ? "on" : ""} onClick={() => setTab(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="chatLayout">
          <aside className="directory">
            <div id="channels">
              {rooms.map((item) => {
                const spot = data.locations[`p${item.id}`];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={item.id === issue.id ? "channel currentRoom" : "channel"}
                    onClick={() => {
                      setRoom(item.id);
                      seeRoom(item.id);
                      setTab("Talk");
                    }}
                  >
                    <strong>{item.title}</strong>
                    <small className="roomWhere">{[geoBadge(item), spot?.label].filter(Boolean).join(" · ")}</small>
                    <small>{clip(item.question, 72)}</small>
                  </button>
                );
              })}
            </div>
          </aside>
          <section className="conversation">
            <div className="roomHead">
              <div>
                <button type="button" className="roomName" onClick={() => (location.href = `/problems/${issue.id}`)}>
                  {issue.title}
                </button>
                <p>{issue.question}</p>
                <div className="roomPlace">
                  <span className="scopeBadge">{geoBadge(issue)}</span>
                  {pin || issue.placeLabel ? <span className="placeTag">{pin?.label || issue.placeLabel}</span> : <span>No single pin</span>}
                  <a className="textLink" href={pin ? `/map?at=${pin.id}` : `/map?geo=${issue.geoLevel}`}>
                    View on map
                  </a>
                </div>
              </div>
              <button type="button" className="textLink" onClick={() => toggleStar(issue.id)}>
                <Star aria-hidden /> {user.stars.includes(issue.id) ? "Starred" : "Star"}
              </button>
            </div>
            <div className="transcript" role="log">
              {messages.map((post) => {
                const meta = data.chatMeta[post.id];
                return (
                  <article key={post.id} className="entry">
                    <div className="monogram">{(post.author || user.name).slice(0, 2).toUpperCase()}</div>
                    <div>
                      <div className="byline">
                        <strong>{post.author || user.name}</strong>
                        {meta && meta.type !== "Message" ? <em>{meta.type}{meta.resolved ? " · Resolved" : ""}</em> : null}
                      </div>
                      {meta?.placeLabel ? <div className="msgPlace">{meta.placeLabel}</div> : null}
                      <p>{post.body}</p>
                      <div className="verbs">
                        <button type="button" onClick={() => togglePin(post.id)}>{user.pins.includes(post.id) ? "Unpin" : "Pin"}</button>
                        <button type="button" onClick={() => open({ type: "ideaForm", problemId: issue.id, draft: post.body, sources: [post.id] })}>Build an idea</button>
                        {meta?.type === "Question" ? (
                          <button type="button" onClick={() => toggleResolved(post.id)}>{meta.resolved ? "Reopen" : "Resolve"}</button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
              {!messages.length ? <p className="invitation">No messages yet. Ask a question about this place.</p> : null}
            </div>
            <form id="compose" onSubmit={send}>
              <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder={PROMPTS[type]} aria-label="Message" rows={2} required />
              <div>
                <select aria-label="Message type" value={type} onChange={(event) => setType(event.target.value as MessageType)}>
                  {MESSAGE_TYPES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                <select aria-label="Tag a place" value={place} onChange={(event) => setPlace(event.target.value)}>
                  <option value="">No location tag</option>
                  {Object.values(data.locations).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <button className="primary" type="submit">Send</button>
              </div>
            </form>
          </section>
          <aside className="notebook">
            <h2>Room notes</h2>
            <h4>Location & map</h4>
            <p>{where || issue.scope}</p>
            {pin ? <MiniMap lat={pin.lat} lng={pin.lng} label={pin.label} /> : <p className="scopeNote">This room has no single point. Linked meetings and chapters still appear on the community map.</p>}
            <a className="textLink" href={pin ? `/map?at=${pin.id}` : "/map"}>Open in Local Map</a>
            <a className="textLink" href={`/map?drop=1&issue=${issue.id}`}>Drop a pin for this room</a>
            <h4>Pinned for discussion</h4>
            {user.pins.length ? data.posts.filter((post) => user.pins.includes(post.id) && post.issueId === issue.id).map((post) => <p key={post.id}>{clip(post.body, 90)}</p>) : <p>Pin a message to put it on the next agenda.</p>}
            <button type="button" className="textLink" onClick={() => open({ type: "agenda", issueId: issue.id })}>Review agenda</button>
          </aside>
        </div>
      </PageFrame>
    </section>
  );
}
