"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { firstName, overallPercent, percent, rowsFor, type SortMode } from "@/lib/analysis";
import type { Change, Progress } from "@/lib/progress";

type View = "boxes" | "grid";
const key = (row: number, col: number) => `${row}:${col}`;

export function Tracker({ initial }: { initial: Progress }) {
  const [data, setData] = useState(initial);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [view, setView] = useState<View>("boxes");
  const [sort, setSort] = useState<SortMode>("need");
  const [query, setQuery] = useState("");
  const [onlyCommon, setOnlyCommon] = useState(false);

  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState<Map<string, boolean>>(new Map());
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const say = (text: string, ms = 3500) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };

  // Warn before leaving the page with ticks that are not saved yet.
  useEffect(() => {
    if (pending.size === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending.size]);

  const group = useMemo(() => [...selected].sort((a, b) => a - b), [selected]);
  const { rows, groupSize } = useMemo(
    () => rowsFor(data, group, { query, sort, onlyCommon }),
    [data, group, query, sort, onlyCommon],
  );

  const isDone = (row: number, col: number) => pending.get(key(row, col)) ?? data.sooktas[row].done[col] === 1;

  function toggle(row: number, col: number) {
    if (!editing) return;
    const wanted = !isDone(row, col);
    const saved = data.sooktas[row].done[col] === 1;
    setPending((prev) => {
      const next = new Map(prev);
      if (wanted === saved) next.delete(key(row, col));
      else next.set(key(row, col), wanted);
      return next;
    });
  }

  function onEditButton() {
    if (editing) {
      if (pending.size > 0 && !window.confirm("Leave edit mode and throw away the unsaved ticks?")) return;
      setPending(new Map());
      setEditing(false);
    } else if (password) {
      setEditing(true);
    } else {
      setAsking(true);
    }
  }

  async function save() {
    if (!password || pending.size === 0) return;
    setSaving(true);
    const changes: Change[] = [...pending].map(([k, done]) => {
      const [row, col] = k.split(":").map(Number);
      return { sookta: data.sooktas[row].name, student: data.students[col], done };
    });
    try {
      const res = await fetch("/api/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, changes }),
      });
      const json = (await res.json().catch(() => null)) as { progress?: Progress; error?: string } | null;
      if (res.ok && json?.progress) {
        setData(json.progress);
        setPending(new Map());
        say("Saved. Everyone sees the change in about a minute.");
      } else {
        if (res.status === 401) {
          setPassword(null);
          setEditing(false);
        }
        say(json?.error ?? "Could not save. Please try again.", 6000);
      }
    } catch {
      say("Could not reach the server. Check your connection and try again.", 6000);
    } finally {
      setSaving(false);
    }
  }

  const pick = (i: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="wrap">
      <header>
        <div className="top">
          <div>
            <div className="eyebrow">ವೇದ ಪಾಠ</div>
            <h1 className="serif">Sookta Tracker</h1>
          </div>
          <button className={`edit ${editing ? "on" : ""}`} onClick={onEditButton}>
            {editing ? "Done" : "Edit"}
          </button>
        </div>
        <div className="stats">
          <div><b>{data.students.length}</b>students</div>
          <div><b>{data.sooktas.length}</b>Sooktas</div>
          <div><b>{overallPercent(data)}%</b>complete</div>
        </div>
      </header>

      <section>
        <div className="label">
          Who is attending {selected.size > 0 && <em>{selected.size} selected</em>}
        </div>
        <div className="chips">
          {data.students.map((s, i) => (
            <button key={s} className={`chip ${selected.has(i) ? "sel" : ""}`} aria-pressed={selected.has(i)} onClick={() => pick(i)}>
              <span>{firstName(s)}</span>
              <small>{percent(data, i)}%</small>
              <i><u style={{ width: `${percent(data, i)}%` }} /></i>
            </button>
          ))}
        </div>
        <div className="tools">
          <button className="link" onClick={() => setSelected(new Set(data.students.map((_, i) => i)))}>Select everyone</button>
          <button className="link" onClick={() => setSelected(new Set())}>Clear</button>
          {selected.size > 0 && (
            <label className="switch">
              <input type="checkbox" checked={onlyCommon} onChange={(e) => setOnlyCommon(e.target.checked)} />
              Only Sooktas none of them has done
            </label>
          )}
        </div>
      </section>

      <section>
        <div className="bar">
          <div className="seg" role="tablist">
            <button className={view === "boxes" ? "on" : ""} onClick={() => setView("boxes")}>Boxes</button>
            <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")}>Grid</button>
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Sort Sooktas">
            <option value="need">Most needed first</option>
            <option value="sheet">Sheet order</option>
            <option value="least">Least needed first</option>
          </select>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a Sookta" aria-label="Find a Sookta" />
        </div>

        {rows.length === 0 ? (
          <div className="empty">No Sooktas match.</div>
        ) : view === "boxes" ? (
          <div className={`boxes ${editing ? "editing" : ""}`}>
            {rows.map((r) => {
              const complete = r.missing.length === 0;
              return (
                <div key={r.index} className={`box ${selected.size > 0 && r.missing.length === groupSize ? "all" : ""} ${complete ? "complete" : ""}`}>
                  <h3 className="serif">{r.name}</h3>
                  <div className="count"><b>{r.missing.length}</b>of {groupSize} still need it</div>
                  {complete ? (
                    <div className="done">Everyone has done this</div>
                  ) : (
                    <ul>
                      {r.missing.map((i) => {
                        const marked = pending.get(key(r.index, i)) === true;
                        return (
                          <li key={i}>
                            {editing ? (
                              <button className={`pickname ${marked ? "marked" : ""}`} onClick={() => toggle(r.index, i)} aria-pressed={marked}>
                                {marked && "✓ "}{data.students[i]}
                              </button>
                            ) : (
                              data.students[i]
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`gridwrap ${editing ? "editing" : ""}`}>
            <table>
              <thead>
                <tr>
                  <th className="name">Sookta</th>
                  <th className="need">Need</th>
                  {data.students.map((s, i) => (
                    <th key={s} className={`cell ${selected.size ? (selected.has(i) ? "pick" : "dim") : ""}`} title={s}>
                      <span>{firstName(s)}</span>
                      <small>{percent(data, i)}%</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.index}>
                    <td className="name">{r.name}</td>
                    <td className="need">{data.students.filter((_, i) => !isDone(r.index, i)).length}</td>
                    {data.students.map((s, i) => {
                      const done = isDone(r.index, i);
                      const changed = pending.has(key(r.index, i));
                      return (
                        <td
                          key={s}
                          className={`c ${selected.size ? (selected.has(i) ? "pick" : "dim") : ""} ${changed ? "changed" : ""}`}
                          onClick={() => toggle(r.index, i)}
                          aria-label={`${s}, ${r.name}: ${done ? "done" : "to learn"}`}
                        >
                          {done ? <b>✓</b> : <s />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer>
        {editing ? "Edit mode. Tap a name in a box to mark it done, or use the Grid to change any tick." : "Updated whenever the teacher saves changes."}
      </footer>

      {editing && (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span>{pending.size === 0 ? "No changes yet" : `${pending.size} unsaved ${pending.size === 1 ? "change" : "changes"}`}</span>
          <button className="btn" disabled={pending.size === 0 || saving} onClick={() => setPending(new Map())}>Discard</button>
          <button className="btn gold" disabled={pending.size === 0 || saving} onClick={save}>{saving ? "Saving..." : "Save changes"}</button>
        </div>
      )}

      {asking && (
        <PasswordDialog
          onCancel={() => setAsking(false)}
          onUnlocked={(pw) => {
            setPassword(pw);
            setAsking(false);
            setEditing(true);
          }}
        />
      )}

      <div className={`toast ${toast ? "show" : ""}`} role="status">{toast}</div>
    </div>
  );
}

function PasswordDialog({ onCancel, onUnlocked }: { onCancel: () => void; onUnlocked: (password: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: value }),
      });
      if (res.ok) return onUnlocked(value);
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(json?.error ?? "Could not check the password.");
    } catch {
      setError("Could not reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Unlock editing" onClick={onCancel}>
      <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="serif">Unlock editing</h2>
        <input type="password" autoFocus autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Password" aria-label="Password" />
        {error && <p role="alert" className="err">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn gold" disabled={busy || value === ""}>{busy ? "Checking..." : "Unlock"}</button>
        </div>
      </form>
    </div>
  );
}
