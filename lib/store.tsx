"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { legacyScope, normalizeGeo } from "./geo";
import { addTally, cleanReason, emptyTally, normalizeVoteChoice } from "./idea-votes";
import { validateIdeaMeeting } from "./idea-workspace";
import { emptyCommunity, nextId, presentCommunity, sampleCommunity } from "./model";
import type { Community, DialogState, EventRec, LayoutMode, MessageType, Pin, Plan, Post, UserState, VoteChoice } from "./types";

const STORAGE = "shp-community-v1";

function noteAuthor(explicit: string | null | undefined, fallback: string) {
  const name = explicit?.trim() || fallback.trim();
  return name || "Neighbor";
}

const defaultUser = (): UserState => ({
  name: "Neighbor",
  saved: [],
  thanks: [],
  votes: {},
  voteReasons: {},
  priority: {},
  rsvp: [],
  read: false,
  pins: [],
  stars: [],
  tracking: {},
  seen: {},
  seenEvents: -1,
  layouts: { problems: "List", ideas: "Cards", problemsGroup: "stage", ideasGroup: "stage" },
  pledge: null,
});

type Store = {
  data: Community;
  user: UserState;
  source: "sample" | "supabase";
  ready: boolean;
  dialog: DialogState;
  open: (dialog: DialogState) => void;
  close: () => void;
  setName: (name: string) => void;
  setLayout: (which: "problems" | "ideas", layout: LayoutMode) => void;
  setGroup: (which: "problems" | "ideas", group: "stage" | "topic") => void;
  toggleSaved: (id: number) => void;
  vote: (postId: number, choice: VoteChoice | null, reason?: string | null) => void;
  setPriority: (issueId: number, postId: number | null) => void;
  toggleRsvp: (eventId: number) => void;
  toggleThank: (postId: number) => void;
  togglePin: (postId: number) => void;
  toggleStar: (issueId: number) => void;
  toggleResolved: (postId: number) => void;
  editPost: (postId: number, body: string) => void;
  seeRoom: (issueId: number) => void;
  seeEvent: (eventId: number) => void;
  markRead: () => void;
  setPledge: (amount: number, monthly: boolean) => void;
  clearPledge: () => void;
  moveProblem: (id: number, column: number) => void;
  moveIdea: (id: number, stage: number) => void;
  addIssue: (input: {
    title: string;
    question: string;
    category: string;
    scope: string;
    geoLevel?: Community["issues"][number]["geoLevel"];
    city?: string | null;
    state?: string | null;
    country?: string | null;
    placeLabel?: string | null;
    urgency: number;
    severity: number;
    impact: number;
    related?: number;
    why?: string;
    pin?: Pin | null;
  }) => number;
  addPost: (input: {
    issueId: number;
    body: string;
    type?: MessageType;
    kind?: number;
    parentId?: number | null;
    placeId?: string | null;
    placeLabel?: string | null;
    author?: string | null;
  }) => number;
  addIdea: (input: {
    problemId: number;
    body: string;
    shortTitle?: string | null;
    metric: string;
    risk: string;
    targets: number[];
    parentId?: number | null;
    sources?: number[];
    sourcePostId?: number | null;
    author?: string | null;
  }) => number;
  updateProgress: (postId: number, stage: number, note: string) => void;
  addEdge: (from: number, to: number, reason: string) => void;
  addEvent: (input: {
    title: string;
    format: number;
    issueId: number;
    when: string;
    agenda?: string;
    online: boolean;
    joinUrl?: string;
    pin?: Pin | null;
    ideaPostId?: number | null;
  }) => number;
  scheduleIdeaMeeting: (input: {
    postId: number;
    issueId: number;
    title: string;
    startsAt: string;
    online: boolean;
    joinUrl?: string | null;
    agenda?: string | null;
  }) => Promise<{ id: number } | { error: string }>;
  addPin: (pin: Pin) => void;
  reload: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

function readLocal(): { data?: Community; user?: UserState } | null {
  try {
    const raw = localStorage.getItem(STORAGE);
    return raw ? (JSON.parse(raw) as { data?: Community; user?: UserState }) : null;
  } catch {
    return null;
  }
}

function clientKey() {
  const key = "shp-client";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const next = crypto.randomUUID();
  localStorage.setItem(key, next);
  return next;
}

export function getClientKey() {
  return clientKey();
}

function mappedVotes(votes: UserState["votes"] | undefined) {
  const next: UserState["votes"] = {};
  for (const [id, choice] of Object.entries(votes ?? {})) {
    const mapped = normalizeVoteChoice(choice);
    if (mapped) next[Number(id)] = mapped;
  }
  return next;
}

async function send(path: string, body: unknown, method = "POST") {
  try {
    const response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) return { persisted: false };
    return (await response.json()) as { persisted?: boolean };
  } catch {
    return { persisted: false };
  }
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Community>(emptyCommunity);
  const [user, setUser] = useState<UserState>(defaultUser);
  const [source, setSource] = useState<"sample" | "supabase">("sample");
  const [ready, setReady] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const reload = useCallback(async () => {
    const key = localStorage.getItem("shp-client") || clientKey();
    const response = await fetch(`/api/community?client=${encodeURIComponent(key)}`).catch(() => null);
    if (!response?.ok) return;
    const payload = (await response.json()) as {
      source?: "sample" | "supabase";
      data?: Community;
      mine?: { votes: UserState["votes"]; voteReasons?: UserState["voteReasons"]; priority?: UserState["priority"]; rsvps: number[]; pledge: UserState["pledge"] };
    };
    if (!payload.data) return;
    setSource(payload.source === "supabase" ? "supabase" : "sample");
    setData(presentCommunity(payload.data));
    if (payload.mine) {
      setUser((current) => ({
        ...current,
        votes: { ...mappedVotes(current.votes), ...payload.mine?.votes },
        voteReasons: payload.mine?.voteReasons ?? current.voteReasons,
        priority: payload.mine?.priority ?? current.priority,
        rsvp: payload.mine?.rsvps ?? current.rsvp,
        pledge: payload.mine?.pledge ?? current.pledge,
      }));
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    const key = clientKey();
    const local = readLocal();
    const layouts = (() => {
      try {
        return JSON.parse(localStorage.getItem("shpLayouts") || "{}") as Partial<UserState["layouts"]>;
      } catch {
        return {};
      }
    })();
    (async () => {
      const response = await fetch(`/api/community?client=${encodeURIComponent(key)}`).catch(() => null);
      const payload = response ? ((await response.json()) as { source: "sample" | "supabase"; data: Community; mine: { votes: UserState["votes"]; voteReasons?: UserState["voteReasons"]; priority?: UserState["priority"]; rsvps: number[]; pledge: UserState["pledge"] } }) : null;
      if (cancel) return;
      const baseUser = {
        ...defaultUser(),
        ...local?.user,
        votes: mappedVotes(local?.user?.votes),
        voteReasons: local?.user?.voteReasons ?? {},
        priority: local?.user?.priority ?? {},
        layouts: { ...defaultUser().layouts, ...layouts, ...local?.user?.layouts },
      };
      if (payload?.source === "supabase") {
        setSource("supabase");
        setData(presentCommunity(payload.data));
        setUser({
          ...baseUser,
          votes: { ...baseUser.votes, ...payload.mine.votes },
          voteReasons: payload.mine.voteReasons ?? baseUser.voteReasons,
          priority: payload.mine.priority ?? {},
          rsvp: payload.mine.rsvps,
          pledge: payload.mine.pledge,
        });
      } else if (payload?.data) {
        setSource("sample");
        setData(presentCommunity(payload.data));
        setUser(baseUser);
      } else if (local?.data) {
        setData(presentCommunity(local.data));
        setUser(baseUser);
      } else {
        setData(sampleCommunity());
        setUser(baseUser);
      }
      setReady(true);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const layouts = user.layouts;
    localStorage.setItem("shpLayouts", JSON.stringify(layouts));
    localStorage.setItem(STORAGE, JSON.stringify(source === "supabase" ? { user } : { data, user }));
  }, [data, user, ready, source]);

  const api = useMemo<Store>(() => {
    const patchUser = (recipe: (current: UserState) => UserState) => setUser((current) => recipe(current));
    const patchData = (recipe: (current: Community) => Community) => setData((current) => recipe(current));
    return {
      data,
      user,
      source,
      ready,
      dialog,
      open: setDialog,
      close: () => setDialog(null),
      setName: (name) => patchUser((current) => ({ ...current, name: name.trim() || current.name })),
      setLayout: (which, layout) => patchUser((current) => ({ ...current, layouts: { ...current.layouts, [which]: layout } })),
      setGroup: (which, group) =>
        patchUser((current) => ({
          ...current,
          layouts: { ...current.layouts, [which === "problems" ? "problemsGroup" : "ideasGroup"]: group },
        })),
      toggleSaved: (id) =>
        patchUser((current) => ({
          ...current,
          saved: current.saved.includes(id) ? current.saved.filter((item) => item !== id) : [...current.saved, id],
        })),
      vote: (postId, choice, reason) => {
        const cleaned = cleanReason(reason);
        const storedReason = choice === "Not yet" && cleaned.ok ? cleaned.reason : null;
        const previous = normalizeVoteChoice(user.votes[postId] ?? null);
        patchUser((current) => {
          const votes = { ...current.votes };
          const voteReasons = { ...(current.voteReasons ?? {}) };
          if (choice) votes[postId] = choice;
          else delete votes[postId];
          if (storedReason) voteReasons[postId] = storedReason;
          else delete voteReasons[postId];
          return { ...current, votes, voteReasons };
        });
        if (previous !== choice) {
          patchData((current) => {
            let tally = current.voteTallies?.[postId] ?? emptyTally();
            if (previous) tally = addTally(tally, previous, -1);
            if (choice) tally = addTally(tally, choice, 1);
            return { ...current, voteTallies: { ...(current.voteTallies ?? {}), [postId]: tally } };
          });
        }
        void send("/api/votes", { clientKey: getClientKey(), postId, choice, reason: storedReason });
      },
      setPriority: (issueId, postId) => {
        const previous = user.priority?.[issueId] ?? null;
        if (previous === postId || (postId == null && previous == null)) return;
        patchUser((current) => {
          const priority = { ...(current.priority ?? {}) };
          if (postId == null) delete priority[issueId];
          else priority[issueId] = postId;
          return { ...current, priority };
        });
        patchData((current) => {
          const issueCounts = { ...(current.priorities?.[issueId] ?? {}) };
          if (previous != null) {
            const left = (issueCounts[previous] ?? 0) - 1;
            if (left <= 0) delete issueCounts[previous];
            else issueCounts[previous] = left;
          }
          if (postId != null) issueCounts[postId] = (issueCounts[postId] ?? 0) + 1;
          return { ...current, priorities: { ...(current.priorities ?? {}), [issueId]: issueCounts } };
        });
        void send("/api/ideas/priority", { clientKey: getClientKey(), issueId, postId });
      },
      toggleRsvp: (eventId) => {
        let going = false;
        patchUser((current) => {
          going = !current.rsvp.includes(eventId);
          return { ...current, rsvp: going ? [...current.rsvp, eventId] : current.rsvp.filter((id) => id !== eventId) };
        });
        void send("/api/rsvps", { clientKey: localStorage.getItem("shp-client"), eventId, going });
      },
      toggleThank: (postId) =>
        patchUser((current) => ({
          ...current,
          thanks: current.thanks.includes(postId) ? current.thanks.filter((id) => id !== postId) : [...current.thanks, postId],
        })),
      togglePin: (postId) =>
        patchUser((current) => ({
          ...current,
          pins: current.pins.includes(postId) ? current.pins.filter((id) => id !== postId) : [...current.pins, postId],
        })),
      toggleStar: (issueId) =>
        patchUser((current) => ({
          ...current,
          stars: current.stars.includes(issueId) ? current.stars.filter((id) => id !== issueId) : [...current.stars, issueId],
        })),
      toggleResolved: (postId) => {
        patchData((current) => {
          const meta = current.chatMeta[postId];
          if (!meta) return current;
          return { ...current, chatMeta: { ...current.chatMeta, [postId]: { ...meta, resolved: !meta.resolved } } };
        });
        void send("/api/posts", { id: postId, resolved: "toggle" }, "PATCH");
      },
      editPost: (postId, body) => {
        patchData((current) => ({
          ...current,
          posts: current.posts.map((post) => (post.id === postId ? { ...post, body } : post)),
        }));
        void send("/api/posts", { id: postId, body }, "PATCH");
      },
      seeRoom: (issueId) =>
        patchUser((current) => {
          const latest = data.posts.filter((post) => post.issueId === issueId).reduce((max, post) => Math.max(max, post.id), -1);
          if ((current.seen[issueId] ?? -1) === latest) return current;
          return { ...current, seen: { ...current.seen, [issueId]: latest } };
        }),
      seeEvent: (eventId) =>
        patchUser((current) => {
          const prev = current.seenEvents ?? -1;
          if (eventId <= prev) return current;
          return { ...current, seenEvents: eventId };
        }),
      markRead: () =>
        patchUser((current) => {
          const seen = { ...current.seen };
          for (const post of data.posts) {
            const prev = seen[post.issueId] ?? -1;
            if (post.id > prev) seen[post.issueId] = post.id;
          }
          const seenEvents = data.events.reduce((max, event) => Math.max(max, event.id), -1);
          const unchanged = current.read && (current.seenEvents ?? -1) === seenEvents && data.posts.every((post) => (current.seen[post.issueId] ?? -1) >= post.id);
          if (unchanged) return current;
          return { ...current, read: true, seen, seenEvents };
        }),
      setPledge: (amount, monthly) => {
        patchUser((current) => ({ ...current, pledge: { amount, monthly } }));
        void send("/api/pledges", { clientKey: localStorage.getItem("shp-client"), amount, monthly });
      },
      clearPledge: () => {
        patchUser((current) => ({ ...current, pledge: null }));
        void send("/api/pledges", { clientKey: localStorage.getItem("shp-client") }, "DELETE");
      },
      moveProblem: (id, column) => patchUser((current) => ({ ...current, tracking: { ...current.tracking, [id]: column } })),
      moveIdea: (id, stage) => {
        patchData((current) => {
          const plan = current.plans[id] ?? {
            postId: id,
            stage: 0,
            metric: null,
            risk: null,
            sample: false,
            parentId: null,
            sourcePostId: null,
            targets: [current.posts.find((post) => post.id === id)?.issueId ?? 0],
            sources: [],
            notes: [],
            unmapped: false,
          };
          return { ...current, plans: { ...current.plans, [id]: { ...plan, stage } } };
        });
        void send("/api/plans", { postId: id, stage }, "PATCH");
      },
      addIssue: (input) => {
        const id = nextId(data.issues);
        const pin = input.pin ? { ...input.pin, id: `p${id}`, kind: "problem" as const } : null;
        const geo = normalizeGeo({
          scope: input.scope,
          geoLevel: input.geoLevel,
          city: input.city,
          state: input.state,
          country: input.country,
          placeLabel: input.placeLabel ?? pin?.label,
        });
        const scope = input.geoLevel ? legacyScope(geo) : input.scope;
        const issue = {
          id,
          category: input.category,
          title: input.title,
          question: input.question,
          interest: 0,
          signals: 0,
          scope,
          siteScope: scope,
          placeLabel: input.placeLabel ?? pin?.label ?? null,
          ...geo,
          urgency: input.urgency,
          severity: input.severity,
          impact: input.impact,
          backgroundUrl: null,
          illustrative: false,
          imageUrl: null,
          imageAlt: null,
          imageCredit: null,
          imageLicense: null,
          imageSourceUrl: null,
          imageProvider: null,
          featured: false,
          featuredRank: null,
        };
        patchData((current) => {
          const edges = input.related != null && input.why ? [...current.edges, { from: id, to: input.related, reason: input.why }] : current.edges;
          const locations = pin ? { ...current.locations, [pin.id]: pin } : current.locations;
          return { ...current, issues: [...current.issues, issue], edges, locations };
        });
        void send("/api/issues", {
          issue: {
            id,
            category: input.category,
            title: input.title,
            question: input.question,
            scope,
            site_scope: scope,
            geo_level: geo.geoLevel,
            city: geo.city,
            state: geo.state,
            country: geo.country,
            place_label: issue.placeLabel,
            urgency: input.urgency,
            severity: input.severity,
            impact: input.impact,
            latitude: pin?.lat ?? null,
            longitude: pin?.lng ?? null,
            illustrative: false,
            interest: 0,
            signals: 0,
          },
          edge: input.related != null && input.why ? { from: id, to: input.related, reason: input.why } : null,
          pin,
        });
        return id;
      },
      addPost: (input) => {
        const id = nextId(data.posts);
        const post: Post = {
          id,
          issueId: input.issueId,
          kind: input.kind ?? 0,
          author: noteAuthor(input.author, user.name),
          body: input.body,
          example: false,
          createdAt: new Date().toISOString(),
        };
        patchUser((current) => (current.read ? { ...current, read: false } : current));
        patchData((current) => ({
          ...current,
          posts: [...current.posts, post],
          chatMeta: {
            ...current.chatMeta,
            [id]: {
              postId: id,
              type: input.type ?? "Message",
              resolved: false,
              example: false,
              parentId: input.parentId ?? null,
              placeId: input.placeId ?? null,
              placeLabel: input.placeLabel ?? null,
            },
          },
        }));
        void send("/api/posts", { post, type: input.type ?? "Message", parentId: input.parentId ?? null, placeId: input.placeId ?? null, placeLabel: input.placeLabel ?? null });
        return id;
      },
      addIdea: (input) => {
        const id = nextId(data.posts);
        const post: Post = {
          id,
          issueId: input.problemId,
          kind: 3,
          author: noteAuthor(input.author, user.name),
          body: input.body,
          shortTitle: input.shortTitle?.trim() || null,
          example: false,
          createdAt: new Date().toISOString(),
        };
        patchUser((current) => (current.read ? { ...current, read: false } : current));
        const plan: Plan = {
          postId: id,
          stage: 0,
          metric: input.metric,
          risk: input.risk,
          sample: false,
          parentId: input.parentId ?? null,
          sourcePostId: input.sourcePostId ?? null,
          targets: input.targets,
          sources: input.sources ?? [],
          notes: [],
          unmapped: false,
        };
        patchData((current) => ({ ...current, posts: [...current.posts, post], plans: { ...current.plans, [id]: plan } }));
        void send("/api/plans", { post, plan });
        return id;
      },
      updateProgress: (postId, stage, note) => {
        patchData((current) => {
          const existing = current.plans[postId];
          const plan: Plan = existing ?? {
            postId,
            stage,
            metric: null,
            risk: null,
            sample: false,
            parentId: null,
            sourcePostId: null,
            targets: [current.posts.find((post) => post.id === postId)?.issueId ?? 0],
            sources: [],
            notes: [],
            unmapped: false,
          };
          return {
            ...current,
            plans: { ...current.plans, [postId]: { ...plan, stage, notes: [...plan.notes, { stage, body: note, at: Date.now() }] } },
          };
        });
        void send("/api/plans", { postId, stage, note, at: Date.now() }, "PATCH");
      },
      addEdge: (from, to, reason) => {
        patchData((current) => ({ ...current, edges: [...current.edges, { from, to, reason }] }));
        void send("/api/edges", { from, to, reason });
      },
      addEvent: (input) => {
        const id = nextId(data.events);
        const when = new Date(input.when);
        const event: EventRec = {
          id,
          title: input.title,
          format: input.format,
          dayOffset: 0,
          hour: when.getHours(),
          minute: when.getMinutes(),
          startsAt: when.toISOString(),
          issueId: input.issueId,
          agenda: input.agenda || null,
          online: input.online,
          joinUrl: input.joinUrl || null,
          ideaPostId: input.ideaPostId ?? null,
          illustrative: false,
          createdAt: new Date().toISOString(),
        };
        patchUser((current) => (current.read ? { ...current, read: false } : current));
        patchData((current) => ({
          ...current,
          events: [...current.events, event],
          locations: input.pin ? { ...current.locations, [input.pin.id]: { ...input.pin, id: input.pin.id || `m${id}` } } : current.locations,
        }));
        void send("/api/events", { event, pin: input.pin ? { ...input.pin, id: input.pin.id || `m${id}` } : null });
        return id;
      },
      scheduleIdeaMeeting: async (input) => {
        const checked = validateIdeaMeeting({
          title: input.title,
          startsAt: input.startsAt,
          online: input.online,
          joinUrl: input.joinUrl ?? "",
          agenda: input.agenda ?? "",
        });
        if (!checked.ok) return { error: checked.error };
        const id = nextId(data.events);
        const when = new Date(checked.meeting.startsAt);
        const event: EventRec = {
          id,
          title: checked.meeting.title,
          format: 1,
          dayOffset: 0,
          hour: when.getHours(),
          minute: when.getMinutes(),
          startsAt: checked.meeting.startsAt,
          issueId: input.issueId,
          agenda: checked.meeting.agenda,
          online: checked.meeting.online,
          joinUrl: checked.meeting.joinUrl,
          ideaPostId: input.postId,
          illustrative: false,
          createdAt: new Date().toISOString(),
        };
        const response = await fetch("/api/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event }),
        }).catch(() => null);
        const payload = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : {};
        if (!response || !response.ok) return { error: payload.error || "Could not schedule that meeting." };
        patchUser((current) => (current.read ? { ...current, read: false } : current));
        patchData((current) => ({ ...current, events: [...current.events, event] }));
        return { id };
      },
      addPin: (pin) => {
        patchData((current) => ({ ...current, locations: { ...current.locations, [pin.id]: pin } }));
        void send("/api/issues", { pin });
      },
      reload,
    };
  }, [data, user, source, ready, dialog, reload]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCommunity() {
  const store = useContext(Ctx);
  if (!store) throw new Error("Community provider missing");
  return store;
}

/** Refetch the community once when a brief, idea, or meeting is missing from the store. */
export function useReloadIfMissing(missing: boolean, token = "") {
  const { ready, reload } = useCommunity();
  const [attempt, setAttempt] = useState<{ token: string; state: "idle" | "loading" | "done" }>({ token, state: "idle" });
  const state = attempt.token === token ? attempt.state : "idle";
  useEffect(() => {
    if (!ready || !missing || state !== "idle") return;
    setAttempt({ token, state: "loading" });
    void reload().finally(() => setAttempt((current) => (current.token === token ? { token, state: "done" } : current)));
  }, [ready, missing, state, reload, token]);
  if (!missing) return "found" as const;
  if (!ready || state !== "done") return "pending" as const;
  return "missing" as const;
}
