"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { abbreviations, firstName, overallPercent, percent, rowsFor, type SortMode } from "@/lib/analysis";
import unlockFile from "../../data/unlock.json";
import { checkKey, SaveError, saveProgress } from "@/lib/github-client";
import { cleanSooktaName, MAX_SOOKTA_NAME, type Change, type Progress } from "@/lib/progress";
import { unlockKey, type UnlockData } from "@/lib/unlock";

type View = "boxes" | "grid";
const key = (row: number, col: number) => `${row}:${col}`;
const STORED_KEY = "sookta-tracker-editing-key";

export function Tracker({ initial }: { initial: Progress }) {
  const [data, setData] = useState(initial);
  /** Sooktas added in edit mode that are not saved yet. They sit after the saved ones, ticked for nobody. */
  const [extra, setExtra] = useState<string[]>([]);
  /** Saved Sooktas marked for deletion. They stay on screen, dimmed, until Save changes, so the removal can be undone. */
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [view, setView] = useState<View>("boxes");
  const [sort, setSort] = useState<SortMode>("need");
  const [query, setQuery] = useState("");
  const [onlyCommon, setOnlyCommon] = useState(false);

  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<Map<string, boolean>>(new Map());
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const say = (text: string, ms = 3500) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };

  /** Saved data plus Sooktas added in this edit. Decides which boxes exist and in what order, so they do not jump while you tick. */
  const shown: Progress = useMemo(
    () => ({ students: data.students, sooktas: [...data.sooktas, ...extra.map((name) => ({ name, done: data.students.map(() => 0 as const) }))] }),
    [data, extra],
  );
  /** Shown data with the unsaved ticks applied. Every count, percentage and name list reads from this, in both views. */
  const live: Progress = useMemo(
    () => ({
      students: shown.students,
      sooktas: shown.sooktas.map((s, r) => ({
        name: s.name,
        done: s.done.map((d, c) => ((pending.get(key(r, c)) ?? d === 1) ? 1 : 0) as 0 | 1),
      })),
    }),
    [shown, pending],
  );
  /** What the page counts and shows in totals: everything except Sooktas marked for deletion. */
  const kept: Progress = useMemo(() => ({ students: live.students, sooktas: live.sooktas.filter((s) => !removed.has(s.name)) }), [live, removed]);
  const unsaved = pending.size + extra.length + removed.size;

  // Warn before leaving the page with changes that are not saved yet.
  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const group = useMemo(() => [...selected].sort((a, b) => a - b), [selected]);
  const { rows, groupSize } = useMemo(
    () => rowsFor(shown, group, { query, sort, onlyCommon }),
    [shown, group, query, sort, onlyCommon],
  );
  const members = group.length ? group : shown.students.map((_, i) => i);
  const short = useMemo(() => abbreviations(shown.students), [shown.students]);

  const isDone = (row: number, col: number) => live.sooktas[row].done[col] === 1;

  function toggle(row: number, col: number) {
    if (!editing || removed.has(shown.sooktas[row].name)) return;
    const wanted = !isDone(row, col);
    const saved = shown.sooktas[row].done[col] === 1;
    setPending((prev) => {
      const next = new Map(prev);
      if (wanted === saved) next.delete(key(row, col));
      else next.set(key(row, col), wanted);
      return next;
    });
  }

  function addSookta(raw: string): string | null {
    const name = cleanSooktaName(raw);
    if (name === "") return "Type the Sookta's name.";
    if (name.length > MAX_SOOKTA_NAME) return `A name can be at most ${MAX_SOOKTA_NAME} characters.`;
    if (shown.sooktas.some((s) => s.name.toLowerCase() === name.toLowerCase())) return `"${name}" is already in the list.`;
    setExtra((prev) => [...prev, name]);
    setQuery("");
    setSort("need");
    return null;
  }

  function removeExtra(row: number) {
    const at = row - data.sooktas.length;
    setExtra((prev) => prev.filter((_, i) => i !== at));
    // Rows after the removed one move up by one, so ticks on added rows are cleared rather than guessed.
    setPending((prev) => new Map([...prev].filter(([k]) => Number(k.split(":")[0]) < data.sooktas.length)));
  }

  function removeSaved(row: number) {
    const name = shown.sooktas[row].name;
    if (!window.confirm(`Remove "${name}" from the list? Its ticks go with it. You can still undo this until you save.`)) return;
    setRemoved((prev) => new Set(prev).add(name));
    setPending((prev) => new Map([...prev].filter(([k]) => Number(k.split(":")[0]) !== row)));
  }

  function restore(name: string) {
    setRemoved((prev) => {
      const next = new Set(prev);
      next.delete(name);
      return next;
    });
  }

  function discard() {
    setPending(new Map());
    setExtra([]);
    setRemoved(new Set());
  }

  function forgetKey() {
    window.localStorage.removeItem(STORED_KEY);
    setToken(null);
  }

  async function onEditButton() {
    if (editing) {
      if (unsaved > 0 && !window.confirm("Leave edit mode and throw away the unsaved changes?")) return;
      discard();
      setEditing(false);
      return;
    }
    // The remembered key is read here, on click, so the first paint matches the built page.
    const remembered = token ?? window.localStorage.getItem(STORED_KEY);
    if (!remembered) return setAsking(true);
    setChecking(true);
    try {
      await checkKey(remembered);
      setToken(remembered);
      setEditing(true);
    } catch (e) {
      if (e instanceof SaveError && e.kind === "key") {
        forgetKey();
        say(e.message, 6000);
        setAsking(true);
      } else {
        say(e instanceof Error ? e.message : "Could not check the key.", 6000);
      }
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    if (!token || unsaved === 0) return;
    setSaving(true);
    const changes: Change[] = [...pending].map(([k, done]) => {
      const [row, col] = k.split(":").map(Number);
      return { sookta: shown.sooktas[row].name, student: shown.students[col], done };
    });
    try {
      const saved = await saveProgress(token, extra, changes, [...removed]);
      setData(saved);
      discard();
      say("Saved. Everyone sees the change in a minute or two.");
    } catch (e) {
      if (e instanceof SaveError && e.kind === "key") {
        forgetKey();
        setEditing(false);
      }
      say(e instanceof Error ? e.message : "Could not save. Please try again.", 7000);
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
          <button className={`edit ${editing ? "on" : ""}`} onClick={onEditButton} disabled={checking}>
            {editing ? "Done" : checking ? "Checking..." : "Edit"}
          </button>
        </div>
        <div className="stats">
          <div><b>{kept.students.length}</b>students</div>
          <div><b>{kept.sooktas.length}</b>Sooktas</div>
          <div><b>{overallPercent(kept)}%</b>complete</div>
        </div>
      </header>

      <section>
        <div className="label">
          Who is attending {selected.size > 0 && <em>{selected.size} selected</em>}
        </div>
        <p className="hint">Select two or more students to find common suktas</p>
        <div className="chips">
          {live.students.map((s, i) => (
            <button key={s} className={`chip ${selected.has(i) ? "sel" : ""}`} aria-pressed={selected.has(i)} onClick={() => pick(i)}>
              <span>{firstName(s)}</span>
              <small>{percent(kept, i)}%</small>
              <i><u style={{ width: `${percent(kept, i)}%` }} /></i>
            </button>
          ))}
        </div>
        <div className="tools">
          <button className="link" onClick={() => setSelected(new Set(live.students.map((_, i) => i)))}>Select everyone</button>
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
        {editing && <AddSooktaForm onAdd={addSookta} />}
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
              const isNew = r.index >= data.sooktas.length;
              if (removed.has(r.name)) {
                return (
                  <div key={r.index} className="box gone">
                    <h3 className="serif">{r.name}</h3>
                    <div className="count">Will be removed when you save.</div>
                    <button className="link remove" onClick={() => restore(r.name)}>Undo</button>
                  </div>
                );
              }
              // Names still to learn, plus any ticked in this edit so a tap can be taken back.
              const names = members.filter((i) => shown.sooktas[r.index].done[i] === 0 || pending.get(key(r.index, i)) === false);
              const needNow = members.filter((i) => !isDone(r.index, i)).length;
              return (
                <div key={r.index} className={`box ${selected.size > 0 && needNow === groupSize ? "all" : ""} ${needNow === 0 ? "complete" : ""} ${isNew ? "new" : ""}`}>
                  <h3 className="serif">{r.name}</h3>
                  <div className="count"><b>{needNow}</b>of {groupSize} still need it</div>
                  {names.length === 0 ? (
                    <div className="done">Everyone has done this</div>
                  ) : (
                    <ul>
                      {names.map((i) => {
                        const marked = isDone(r.index, i);
                        return (
                          <li key={i}>
                            {editing ? (
                              <button className={`pickname ${marked ? "marked" : ""}`} onClick={() => toggle(r.index, i)} aria-pressed={marked}>
                                {marked && "✓ "}{shown.students[i]}
                              </button>
                            ) : (
                              shown.students[i]
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {editing && (
                    <button className="link remove" onClick={() => (isNew ? removeExtra(r.index) : removeSaved(r.index))}>
                      {isNew ? "Remove (not saved yet)" : "Remove this Sookta"}
                    </button>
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
                  {shown.students.map((s, i) => (
                    <th key={s} className={`cell ${i % 2 === 0 ? "high" : "low"} ${selected.size ? (selected.has(i) ? "pick" : "dim") : ""}`} title={s}>
                      <span className="full">{firstName(s)}</span>
                      <span className="abbr" aria-hidden="true">{short[i]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.index} className={removed.has(r.name) ? "gone" : ""}>
                    <td className="name">
                      <div className="namecell">
                        <span className="nm">{r.name}</span>
                        {editing &&
                          (removed.has(r.name) ? (
                            <button className="link small" onClick={() => restore(r.name)}>Undo</button>
                          ) : (
                            <button className="xbtn" aria-label={`Remove ${r.name}`} onClick={() => (r.index >= data.sooktas.length ? removeExtra(r.index) : removeSaved(r.index))}>
                              ✕
                            </button>
                          ))}
                      </div>
                    </td>
                    {shown.students.map((s, i) => {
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

      {editing && (
        <footer>
          Edit mode. Tap a name in a box to mark it done, or use the Grid to change any tick.{" "}
          <button className="link" onClick={() => { forgetKey(); discard(); setEditing(false); }}>Lock editing on this device</button>
        </footer>
      )}

      {editing && (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span>{unsaved === 0 ? "No changes yet" : `${unsaved} unsaved ${unsaved === 1 ? "change" : "changes"}`}</span>
          <button className="btn" disabled={unsaved === 0 || saving} onClick={discard}>Discard</button>
          <button className="btn gold" disabled={unsaved === 0 || saving} onClick={save}>{saving ? "Saving..." : "Save changes"}</button>
        </div>
      )}

      {asking && (
        <PasswordDialog
          onCancel={() => setAsking(false)}
          onUnlocked={(value, remember) => {
            if (remember) window.localStorage.setItem(STORED_KEY, value);
            setToken(value);
            setAsking(false);
            setEditing(true);
          }}
        />
      )}

      <div className={`toast ${toast ? "show" : ""}`} role="status">{toast}</div>
    </div>
  );
}

function AddSooktaForm({ onAdd }: { onAdd: (name: string) => string | null }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = onAdd(value);
    setError(problem);
    if (!problem) setValue("");
  }

  return (
    <form className="addform" onSubmit={submit}>
      <input
        type="text"
        value={value}
        maxLength={MAX_SOOKTA_NAME + 20}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Add a new Sookta"
        aria-label="New Sookta name"
      />
      <button type="submit" className="btn gold">Add Sookta</button>
      {error && <p role="alert" className="err">{error}</p>}
    </form>
  );
}

function PasswordDialog({ onCancel, onUnlocked }: { onCancel: () => void; onUnlocked: (key: string, remember: boolean) => void }) {
  const [value, setValue] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // The password unlocks the saved editing key here in the browser. Nothing is sent anywhere until the key is used to save.
      const token = await unlockKey(unlockFile as unknown as UnlockData, value);
      await checkKey(token);
      onUnlocked(token, remember);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock editing.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Unlock editing" onClick={onCancel}>
      <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="serif">Unlock editing</h2>
        <input type="password" autoFocus autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Password" aria-label="Password" />
        <label className="remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Stay unlocked on this device
        </label>
        {error && <p role="alert" className="err">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn gold" disabled={busy || value === ""}>{busy ? "Unlocking..." : "Unlock"}</button>
        </div>
      </form>
    </div>
  );
}