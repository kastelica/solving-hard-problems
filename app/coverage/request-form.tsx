"use client";
import { useState, type FormEvent } from "react";

export function CoverageForm() {
  const [level, setLevel] = useState("city");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const fields = new FormData(e.currentTarget);
    try {
      const response = await fetch("/api/coverage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ geoLevel: level, city: level === "city" ? fields.get("city") : null, state: fields.get("state") || null, country: fields.get("country") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save your request.");
      setNotice("Your place is on the coverage list. We’ll prioritize researching useful problems and meetings there.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your request."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} style={{ marginBlock: "2rem" }}><label className="field">Place type<select value={level} onChange={e => setLevel(e.target.value)}><option value="city">City</option><option value="state">State or region</option><option value="country">Country</option></select></label>{level === "city" ? <label className="field">City<input name="city" required maxLength={120} autoComplete="address-level2" /></label> : null}{level !== "country" ? <label className="field">State or region<input name="state" required maxLength={120} autoComplete="address-level1" /><small>Spell out the state or region to keep coverage consistent.</small></label> : null}<label className="field">Country<input name="country" required defaultValue="United States" maxLength={120} autoComplete="country-name" /></label><button className="primary" disabled={busy}>{busy ? "Saving…" : "Request coverage"}</button>{error ? <p role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}</form>;
}
