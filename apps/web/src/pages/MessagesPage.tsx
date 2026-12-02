import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { fmt } from "../lib/time";
import { roleName } from "../lib/roles";
import { EmptyState, PageHeader, SectionCard } from "../components/ui";

type Person = { id: string; name: string; role: string };
type Thread = Person & { lastBody: string; lastAt: string; unread: number };
type Note = { id: string; body: string; mine: boolean; createdAt: string };

export function MessagesPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("with") || "";
  const [threads, setThreads] = useState<Thread[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [person, setPerson] = useState<Person | null>(null);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");

  function loadLists() {
    return Promise.all([
      api<Thread[]>("/messages"),
      api<Person[]>("/messages/people"),
    ]).then(([nextThreads, nextPeople]) => {
      setThreads(nextThreads);
      setPeople(nextPeople);
    });
  }

  useEffect(() => {
    loadLists().catch((error) => setErr(error instanceof Error ? error.message : "Could not load messages"));
  }, []);

  useEffect(() => {
    if (!selected) {
      setNotes([]);
      setPerson(null);
      return;
    }
    api<{ person: Person; messages: Note[] }>(`/messages/${selected}`)
      .then((row) => {
        setPerson(row.person);
        setNotes(row.messages);
        setErr("");
        return loadLists();
      })
      .catch((error) => setErr(error instanceof Error ? error.message : "Could not open this conversation"));
  }, [selected]);

  const known = new Set(threads.map((row) => row.id));
  const extras = people.filter((row) => !known.has(row.id));

  return (
    <div className="page-shell">
      <PageHeader title="Messages" description="Messages stay between a member and the trainer they chose." />
      {err ? <div className="flash">{err}</div> : null}
      <div className={`chat-layout${selected ? " has-thread" : ""}`}>
        <SectionCard title="Conversations" className="chat-list">
          {threads.length === 0 && extras.length === 0 ? (
            <EmptyState title="No one to message" description="Your trainer or assigned members will show up here." />
          ) : (
            <div className="list-stack">
              {threads.map((row) => (
                <button key={row.id} className={`list-row${selected === row.id ? " on" : ""}`} type="button" aria-current={selected === row.id ? "true" : undefined} onClick={() => setParams({ with: row.id })}>
                  <strong>{row.name}{row.unread ? ` (${row.unread})` : ""}</strong>
                  <div className="muted">{row.lastBody}</div>
                </button>
              ))}
              {extras.map((row) => (
                <button key={row.id} className={`list-row${selected === row.id ? " on" : ""}`} type="button" aria-current={selected === row.id ? "true" : undefined} onClick={() => setParams({ with: row.id })}>
                  <strong>{row.name}</strong>
                  <div className="muted">{roleName(row.role)}</div>
                </button>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title={person?.name || "Conversation"} className="chat-pane">
          <button className="btn secondary chat-back" type="button" onClick={() => setParams({})}>Conversations</button>
          {!selected ? <p className="muted">Choose a person.</p> : (
            <>
              <div className="chat-log" aria-live="polite">
                {notes.length === 0 ? <p className="muted">No messages yet.</p> : notes.map((note) => (
                  <article key={note.id} className={`chat-bubble${note.mine ? " mine" : " theirs"}`}>
                    <strong>{note.mine ? "You" : person?.name}</strong>
                    <p>{note.body}</p>
                    <time dateTime={note.createdAt}>{fmt(note.createdAt)}</time>
                  </article>
                ))}
              </div>
              <form className="chat-compose" onSubmit={(event) => {
                event.preventDefault();
                const text = body.trim();
                if (!text) return;
                api<Note>(`/messages/${selected}`, { method: "POST", body: JSON.stringify({ body: text }) })
                  .then((note) => {
                    setNotes((current) => [...current, note]);
                    setBody("");
                    return loadLists();
                  })
                  .catch((error) => setErr(error instanceof Error ? error.message : "Could not send this message"));
              }}>
                <label className="field">
                  <span>Message</span>
                  <textarea value={body} maxLength={1000} onChange={(event) => setBody(event.target.value)} />
                </label>
                <button className="btn" type="submit" disabled={!body.trim()}>Send</button>
              </form>
            </>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
