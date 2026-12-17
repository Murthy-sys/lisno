import { useState } from "react";
import "./caseSharing.css";

export interface Presentation {
  items: Array<{
    scope: string;
    band: string;
    plannedStart: string;
    plannedEnd: string;
    actualStart: string;
    actualEnd: string;
    before: string;
    after: string;
  }>;
}
function display(value: string) {
  return new Date(value + "T00:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
export function PresentationContent({ items }: Presentation) {
  return (
    <div className="case-presentation">
      {items.map((item, index) => (
        <article key={index}>
          <h2>{item.scope}</h2>
          <strong>{item.band}</strong>
          <div className="case-photos">
            {(["before", "after"] as const).map((side) => (
              <figure key={side}>
                <img alt={side + " project view"} src={item[side]} />
                <figcaption>{side === "before" ? "Before" : "After"}</figcaption>
              </figure>
            ))}
          </div>
          <dl>
            {(["planned", "actual"] as const).map((key) => (
              <div key={key}>
                <dt>{key === "planned" ? "Planned" : "Actual"}</dt>
                <dd>
                  {display(item[key === "planned" ? "plannedStart" : "actualStart"])} to{" "}
                  {display(item[key === "planned" ? "plannedEnd" : "actualEnd"])}
                </dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
    </div>
  );
}

export function SharedPresentation({ token }: { token: string }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [data, setData] = useState<Presentation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const base = (import.meta.env.VITE_API_URL ?? "/api/v1").replace(/\/$/, "");
      const response = await fetch(base + "/shared-studies/open", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, requestId }),
      });
      if (response.status === 404 || response.status === 400) {
        setError("This link is unavailable. Ask your Sales contact for a new one.");
        return;
      }
      if (!response.ok) throw Error();
      setData((await response.json()).data);
    } catch {
      setError("Unable to open these projects. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="case-viewer">
      <header>Lisno / Completed projects</header>
      <h1>Project examples</h1>
      {!token ? (
        <p>Reopen the original link from your Sales contact.</p>
      ) : data ? (
        <PresentationContent {...data} />
      ) : (
        <>
          <p>
            Compare before and after photos, project timelines and approximate costs. Opening these examples
            records a link view for the Sales team.
          </p>
          <button type="button" disabled={busy} onClick={open}>
            {busy ? "Opening projects…" : "View projects"}
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </main>
  );
}
