"use client";

import Link from "next/link";
import { useEffect, useId, useMemo } from "react";
import { Bell, CalendarDays, CircleHelp, Lightbulb, MessageSquare, Reply } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { listUpdates, updateByline, updateLabel, type UpdateItem, type UpdateKind } from "@/lib/updates";

const ICONS: Record<UpdateKind, typeof Lightbulb> = {
  idea: Lightbulb,
  question: CircleHelp,
  comment: MessageSquare,
  meeting: CalendarDays,
  reply: Reply,
};

export function UpdatesPanel({ onClose }: { onClose: () => void }) {
  const { data, user, markRead, seeRoom, seeEvent } = useCommunity();
  const titleId = useId();
  const items = useMemo(() => listUpdates(data, user), [data, user]);
  const fresh = items.filter((item) => item.unread);
  const earlier = items.filter((item) => !item.unread);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)").matches;
    if (wide) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  function openItem(item: UpdateItem) {
    if (item.kind === "meeting") seeEvent(item.sourceId);
    else seeRoom(item.issueId);
    onClose();
  }

  return (
    <div className="updatesPanel" role="dialog" aria-labelledby={titleId}>
      <header className="updatesHead">
        <h2 id={titleId}>Updates</h2>
        <button type="button" className="updatesMark" onClick={() => markRead()} disabled={!fresh.length}>
          Mark all read
        </button>
      </header>
      <div className="updatesScroll">
        {items.length ? (
          <>
            {!fresh.length ? <p className="updatesCaught">You’re all caught up</p> : null}
            <UpdateGroup label="New" items={fresh} onOpen={openItem} />
            <UpdateGroup label="Earlier" items={earlier} onOpen={openItem} />
          </>
        ) : (
          <div className="updatesEmpty">
            <Bell aria-hidden />
            <p>You’re all caught up</p>
            <span>Notes, questions, ideas, and meetings will show up here.</span>
          </div>
        )}
      </div>
      <div className="updatesFoot">
        <Link href="/chat" onClick={onClose}>
          Open chat
        </Link>
      </div>
    </div>
  );
}

function UpdateGroup({ label, items, onOpen }: { label: string; items: UpdateItem[]; onOpen: (item: UpdateItem) => void }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="updatesGroup">{label}</h3>
      <ul className="updatesList">
        {items.map((item) => (
          <li key={item.key}>
            <UpdateRow item={item} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function UpdateRow({ item, onOpen }: { item: UpdateItem; onOpen: (item: UpdateItem) => void }) {
  const Icon = ICONS[item.kind];
  const byline = updateByline(item.author, item.at);
  return (
    <Link href={item.href} className={item.unread ? "updateItem isUnread" : "updateItem"} onClick={() => onOpen(item)}>
      <span className={`updateKind kind-${item.kind}`}>
        <Icon aria-hidden />
        {updateLabel(item.kind)}
      </span>
      <span className={item.unread ? "updateDot" : "updateDot quiet"} aria-hidden />
      <strong className="updateTitle">{item.title}</strong>
      {byline ? <span className="updateBy">{byline}</span> : null}
      <span className="updateBody">{item.body}</span>
    </Link>
  );
}
