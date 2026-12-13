import { listSubscribers } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const listed = await listSubscribers(query);
  const exportHref = query ? `/api/admin/subscribers/export?q=${encodeURIComponent(query)}` : "/api/admin/subscribers/export";
  return (
    <section>
      <p className="eyebrow">Admin</p>
      <h1>Subscribers</h1>
      <p className="lede">People who asked for a short note when a problem near them moves forward.</p>
      {!listed.configured ? <p className="authNote">Supabase service role is not configured, so subscribers cannot be loaded.</p> : null}
      {listed.error ? <p className="authNote">{listed.error}</p> : null}
      <dl className="statGrid">
        <div>
          <dt>Active</dt>
          <dd>{listed.active}</dd>
        </div>
      </dl>
      <form className="curationTools" action="/admin/subscribers" method="get">
        <label>
          Search
          <input name="q" defaultValue={query} placeholder="Email, page, or place" />
        </label>
        <button className="primary" type="submit">
          Search
        </button>
        <a className="outline" href={exportHref}>
          Export CSV
        </a>
      </form>
      {query ? <p className="hint">{listed.rows.length} matching this search.</p> : null}
      {listed.configured && !listed.error && listed.rows.length === 0 ? <p>{query ? "No matches." : "No subscribers yet."}</p> : null}
      {listed.rows.length ? (
        <div className="subScroll">
          <table className="subTable">
            <thead>
              <tr>
                <th>Email</th>
                <th>Source</th>
                <th>Page</th>
                <th>Place</th>
                <th>Signed up</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {listed.rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.email}</td>
                  <td>{row.source}</td>
                  <td>{row.pagePath || "—"}</td>
                  <td>{row.place || "—"}</td>
                  <td>{signedUp(row.createdAt)}{row.userId ? " · Member" : ""}</td>
                  <td>{row.unsubscribedAt ? "Unsubscribed" : "Active"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {listed.rows.length === 200 ? <p className="hint">Showing the latest 200. Export CSV for a longer list.</p> : null}
    </section>
  );
}

function signedUp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}
