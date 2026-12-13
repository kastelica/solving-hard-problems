"use client";

import { FormEvent, useState } from "react";
import { useCommunity } from "@/lib/store";

const AMOUNTS = [5, 15, 30, 75];

export function SupportView() {
  const { user, setPledge, clearPledge } = useCommunity();
  const [monthly, setMonthly] = useState(user.pledge?.monthly ? "1" : "0");
  const [amount, setAmount] = useState(String(user.pledge?.amount ?? 15));
  function save(event: FormEvent) {
    event.preventDefault();
    setPledge(Number(amount), monthly === "1");
  }
  return (
    <section className="wrap giving">
      <div>
        <h1>Help Us Out $</h1>
        <p>Help neighbors turn a clear problem into a small, testable next step.</p>
        <h3>Bring more people to the table</h3>
        <p>Meeting space, interpretation, and a way for shift workers to join.</p>
        <h3>Make the research usable</h3>
        <p>Local numbers, sources, and the tradeoff written in plain language.</p>
        <h3>Follow through</h3>
        <p>Notes on what a pilot changed, and what it did not.</p>
      </div>
      <form className="panel" onSubmit={save}>
        <h2>Choose your support</h2>
        <p>Payments are not open. A pledge is a reminder saved on this device. No money is collected.</p>
        {user.pledge ? (
          <p role="status">
            <strong>
              Saved on this device · ${user.pledge.amount.toFixed(2)} {user.pledge.monthly ? "monthly" : "one time"}
            </strong>
          </p>
        ) : null}
        <div className="choices">
          {["One time", "Monthly"].map((label, index) => (
            <label key={label}>
              <input type="radio" name="period" checked={monthly === String(index)} onChange={() => setMonthly(String(index))} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div className="choices">
          {AMOUNTS.map((value) => (
            <button key={value} type="button" aria-pressed={Number(amount) === value} onClick={() => setAmount(String(value))}>
              ${value}
            </button>
          ))}
        </div>
        <label>
          Amount in USD
          <input type="number" min={1} max={100000} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <div className="cluster">
          <button className="primary" type="submit">Save pledge on this device</button>
          {user.pledge ? (
            <button type="button" className="textLink" onClick={clearPledge}>
              Remove pledge
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
