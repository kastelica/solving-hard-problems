"use client";
import { ProblemGoalsLink } from "./goals/problem-goals";
import { LinkedText } from "./linked-text";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCommunity } from "@/lib/store";
import { useViewer } from "@/lib/viewer";
import { MESSAGE_TYPES, clip, roomPosts } from "@/lib/model";
import { geoBadge, type GeoLevel } from "@/lib/geo";
import { findPlace, matchesScope, placeCatalog, placeChoiceFromGeo, type PlaceChoice } from "@/lib/places";
import { CircleHelp, Star } from "lucide-react";
import { CompactToolbar } from "./compact-toolbar";
import { RecordPhoto } from "./problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";
import { ideaHeadline } from "@/lib/idea-title";
import { PlaceSelect } from "./place-select";
import { GeoLabel } from "./geo-label";
import { MiniMap } from "./mini-map";
import type { ChatMeta, MessageType, Pin } from "@/lib/types";

export function ChatView() {
  const params = useSearchParams();
  const { data, user, open, addPost, togglePin, toggleStar, toggleResolved, seeRoom } = useCommunity();
  const viewer = useViewer();
  const [room, setRoom] = useState(Number(params.get("room") ?? 1));
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [geoPlace, setGeoPlace] = useState("");
  const [near, setNear] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"Rooms" | "Talk" | "Notes">("Talk");
  const [text, setText] = useState("");
  const [type, setType] = useState<MessageType>("Message");
  const [place, setPlace] = useState("");
  const taggedRoom = useRef<number | null>(null);
  const catalog = useMemo(() => placeCatalog(data.issues), [data.issues]);
  const placeChoice = useMemo(() => findPlace(catalog, geoPlace, level), [catalog, geoPlace, level]);
  const issue = data.issues.find((item) => item.id === room) ?? data.issues[0];
  const pin = issue ? data.locations[`p${issue.id}`] : undefined;
  const jumpId = Number(params.get("jump") || "");
  const thread = issue ? roomPosts(data, issue.id) : [];
  const jumped = jumpId && issue ? data.posts.find((post) => post.id === jumpId && post.issueId === issue.id && post.kind !== 3) : undefined;
  const messages = jumped && !thread.some((post) => post.id === jumped.id) ? [...thread, jumped] : thread;
  const rooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.issues.filter((item) => {
      if (near && item.geoLevel !== "city") return false;
      if (!matchesScope(item, level, placeChoice)) return false;
      if (!q) return true;
      return [item.title, item.question, item.city, item.state, item.country, data.locations[`p${item.id}`]?.label ?? ""].join(" ").toLowerCase().includes(q);
    });
  }, [data, level, placeChoice, near, query]);
  useEffect(() => {
    if (!issue || taggedRoom.current === issue.id) return;
    taggedRoom.current = issue.id;
    setPlace(placeChoiceFromGeo(issue)?.key ?? "");
  }, [issue]);
  useEffect(() => {
    if (rooms.some((item) => item.id === room)) return;
    if (rooms[0]) setRoom(rooms[0].id);
  }, [rooms, room]);
  useEffect(() => {
    if (!issue) return;
    seeRoom(issue.id);
  }, [issue, seeRoom]);
  useEffect(() => {
    if (!jumpId) return;
    const node = document.getElementById(`post-${jumpId}`);
    if (!node) return;
    node.scrollIntoView({ block: "center" });
    node.classList.add("jumped");
  }, [jumpId, issue?.id, messages.length]);

  function send(event: FormEvent) {
    event.preventDefault();
    if (!issue || !text.trim()) return;
    const chosen = catalog.find((item) => item.key === place) ?? null;
    addPost({
      issueId: issue.id,
      body: text.trim(),
      type,
      kind: type === "Question" ? 0 : type === "Evidence" ? 1 : type === "Concern" ? 2 : type === "Action" ? 4 : 0,
      placeId: chosen?.key ?? null,
      placeLabel: chosen?.label ?? null,
      author: viewer?.displayName || user.name,
    });
    setText("");
    setTab("Talk");
  }

  if (!issue) return null;
  const where = placeChoiceFromGeo(issue)?.label || geoBadge(issue);

  return (
    <section className="wrap commons" data-view={tab}>
      <div className="pageHead chatHead">
        <div className="pageHeadBar">
          <div>
            <h1>Chat</h1>
            <p className="pageLede">One room for each problem. Filter by place, then open the thread.</p>
          </div>
          <button type="button" className="helpIcon" aria-label="How chat works" onClick={() => open({ type: "help" })}>
            <CircleHelp aria-hidden />
          </button>
        </div>
      </div>
      <CompactToolbar
        className="chatBar"
        issues={data.issues}
        level={level}
        near={near}
        onNear={(value) => {
          setNear(value);
          if (value) setGeoPlace("");
        }}
        onLevel={(value) => {
          setLevel(value);
          setGeoPlace("");
        }}
        placeKey={placeChoice?.key ?? ""}
        onPlace={(key, choice) => {
          setGeoPlace(key);
          setNear(false);
          if (choice) setLevel(choice.level);
        }}
        query={query}
        onQuery={setQuery}
        searchLabel="Search rooms"
      />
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
                    <small className="roomWhere">{placeChoiceFromGeo(item)?.label || geoBadge(item)}</small>
                    <small>{clip(item.question, 72)}</small>
                  </button>
                );
              })}
            </div>
          </aside>
          <section className="conversation">
            <div className="roomHead">
              <div className="roomTitle">
                <button type="button" className="roomName" onClick={() => (location.href = `/problems/${issue.id}`)}>
                  {issue.title}
                </button>
                <div className="roomMeta">
                  <p>{issue.question}</p>
                  <div className="roomPlace">
                    <GeoLabel issue={issue} linked />
                    <a className="textLink" href={pin ? `/map?at=${pin.id}&focus=${issue.id}&from=chat` : `/map?geo=${issue.geoLevel}&focus=${issue.id}&from=chat`}>
                      View on SHP Map
                    </a>
                  </div>
                </div>
                <details className="roomDetails">
                  <summary>Details</summary>
                  <p>{issue.question}</p>
                  <div className="roomPlace">
                    <GeoLabel issue={issue} linked />
                    <a className="textLink" href={pin ? `/map?at=${pin.id}&focus=${issue.id}&from=chat` : `/map?geo=${issue.geoLevel}&focus=${issue.id}&from=chat`}>
                      View on SHP Map
                    </a>
                  </div>
                </details>
              </div>
              <button type="button" className={user.stars.includes(issue.id) ? "textLink roomStar on" : "textLink roomStar"} aria-pressed={user.stars.includes(issue.id)} aria-label={user.stars.includes(issue.id) ? "Starred" : "Star"} onClick={() => toggleStar(issue.id)}>
                <Star aria-hidden fill={user.stars.includes(issue.id) ? "currentColor" : "none"} /> <span>{user.stars.includes(issue.id) ? "Starred" : "Star"}</span>
              </button>
            </div>
            <div className="transcript" role="log">
              {messages.map((post) => {
                const meta = data.chatMeta[post.id];
                return (
                  <article key={post.id} id={`post-${post.id}`} className={post.id === jumpId ? "entry jumped" : "entry"}>
                    <div className="monogram">{(post.author || user.name).slice(0, 2).toUpperCase()}</div>
                    <div>
                      <div className="byline">
                        <strong>{post.author || user.name}</strong>
                        {meta && meta.type !== "Message" ? <em>{meta.type}{meta.resolved ? " · Resolved" : ""}</em> : null}
                      </div>
                      {messagePlace(meta, catalog, data.locations) ? <div className="msgPlace">{messagePlace(meta, catalog, data.locations)}</div> : null}
                      <p><LinkedText text={post.body} /></p>
                      <RecordPhoto src={post.imageUrl} alt="" credit={formatPhotoCredit(post)} sourceUrl={post.imageSourceUrl} />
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
              {!messages.length ? <p className="invitation">No messages yet.</p> : null}
            </div>
            <form id="compose" onSubmit={send}>
              <details className="composeMore">
                <summary aria-label="Message type">+</summary>
                <select aria-label="Message type" value={type} onChange={(event) => setType(event.target.value as MessageType)}>
                  {MESSAGE_TYPES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </details>
              <textarea value={text} onChange={(event) => { setText(event.target.value); const node = event.target; node.style.height = "auto"; node.style.height = `${Math.min(node.scrollHeight, 120)}px`; }} placeholder="Message" aria-label="Message" rows={1} required />
              <div className="composeDesk">
                <select aria-label="Message type" value={type} onChange={(event) => setType(event.target.value as MessageType)}>
                  {MESSAGE_TYPES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                <PlaceSelect issues={data.issues} value={place} onChange={(key) => setPlace(key)} emptyLabel="No location tag" label="Tag a place" />
                <button className="primary" type="submit">Send</button>
              </div>
              <button className="primary composeSend" type="submit" aria-label="Send">Send</button>
            </form>
          </section>
          <aside className="notebook">
            <h2>Room notes</h2>
            <h4>Location & map</h4>
            <p>{where || issue.scope}</p>
            {pin ? <MiniMap lat={pin.lat} lng={pin.lng} label={placeChoiceFromGeo(issue)?.label || pin.label} /> : <p className="scopeNote">This room has no single point. Linked meetings and chapters still appear on SHP Map.</p>}
            <a className="textLink" href={pin ? `/map?at=${pin.id}&focus=${issue.id}&from=chat` : `/map?geo=${issue.geoLevel}&focus=${issue.id}&from=chat`}>Open in SHP Map</a>
            <a className="textLink" href={`/map?drop=1&issue=${issue.id}`}>Drop a pin for this room</a>
            <h4>Shared goals</h4><p>See the outcomes this room is working toward, with ideas and actions inside each goal.</p><ProblemGoalsLink problemId={issue.id} />
            <h4>Pinned for discussion</h4>
            {user.pins.length ? data.posts.filter((post) => user.pins.includes(post.id) && post.issueId === issue.id).map((post) => <p key={post.id}>{post.kind === 3 ? ideaHeadline(post) : clip(post.body, 90)}</p>) : <p>Pin a message to put it on the next agenda.</p>}
            <button type="button" className="textLink" onClick={() => open({ type: "agenda", issueId: issue.id })}>Review agenda</button>
          </aside>
        </div>
    </section>
  );
}

function messagePlace(meta: ChatMeta | undefined, catalog: PlaceChoice[], locations: Record<string, Pin>) {
  if (!meta) return null;
  if (meta.placeLabel) return meta.placeLabel;
  if (!meta.placeId) return null;
  return catalog.find((place) => place.key === meta.placeId)?.label ?? locations[meta.placeId]?.label ?? null;
}
