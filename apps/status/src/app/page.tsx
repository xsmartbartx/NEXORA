import {
  categoryLabel,
  components,
  type ComponentCategory,
  type ComponentStatus,
} from "./components";
import { formatUtc, incidents, incidentsNote, maintenanceWindows } from "./incidents";
import { getStatusSnapshot, overallStatus, type ComponentResult } from "./health";

// Probed live on request (with a short shared cache in ./health.ts), never
// at build time — a status baked into the image would be the old
// hand-maintained page again.
export const dynamic = "force-dynamic";

const statusLabel: Record<ComponentStatus, string> = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
};

/** The chrome's badge for each status (chrome.css): green, amber, red, each with its label. */
const statusBadge: Record<ComponentStatus, string> = {
  operational: "badge badge-success",
  degraded: "badge badge-warning",
  down: "badge badge-danger",
};

const headline: Record<ComponentStatus, string> = {
  operational: "All systems operational",
  degraded: "Some systems are slow",
  down: "Some systems are down",
};

/** Platform, then Products, then Infrastructure — matches `components.ts`'s declared order within each group. */
const categoryOrder: ComponentCategory[] = ["platform", "products", "infrastructure"];

function groupByCategory(results: ComponentResult[]): [ComponentCategory, ComponentResult[]][] {
  return categoryOrder
    .map((category): [ComponentCategory, ComponentResult[]] => [
      category,
      results.filter((r) => r.category === category),
    ])
    .filter(([, items]) => items.length > 0);
}

export default async function StatusPage() {
  const snapshot = await getStatusSnapshot(components);
  const overall = overallStatus(snapshot.components);
  const upcomingMaintenance = maintenanceWindows.filter(
    (m) => new Date(m.endsAt).getTime() > snapshot.checkedAt.getTime(),
  );

  return (
    <div className="nx-container-text">
      <header className="st-hero">
        <p className="t-eyebrow">System status</p>
        <div className="st-headline">
          <span className={`st-dot is-${overall}`} aria-hidden="true" />
          <h1 className="t-title-1">{headline[overall]}</h1>
        </div>
      </header>

      {groupByCategory(snapshot.components).map(([category, items]) => (
        <section key={category} className="st-group" aria-labelledby={`st-${category}`}>
          <h2 id={`st-${category}`}>{categoryLabel[category]}</h2>
          <div className="st-panel">
            {items.map((component) => (
              <div key={component.name} className="st-row">
                <div>
                  <p className="st-row__name">{component.name}</p>
                  <p className="st-row__desc">{component.description}</p>
                </div>
                <div className="st-row__meta">
                  {component.latencyMs !== null && <span>{component.latencyMs} ms</span>}
                  <span className={statusBadge[component.status]}>
                    {statusLabel[component.status]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="st-block" aria-labelledby="st-maintenance">
        <h2 id="st-maintenance">Planned maintenance</h2>
        {upcomingMaintenance.length === 0 ? (
          <p className="t-muted">None scheduled.</p>
        ) : (
          <ul className="st-list">
            {upcomingMaintenance.map((m) => (
              <li key={m.id}>
                <span className="st-row__name">{m.title}</span>{" "}
                <span className="t-muted">
                  {m.startsAt} to {m.endsAt}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="st-block" aria-labelledby="st-incidents">
        <h2 id="st-incidents">Incident history</h2>
        {incidents.length === 0 ? (
          <p className="t-muted">
            No incidents have been published. Incidents are listed here as they happen.
          </p>
        ) : (
          <div>
            {incidents.map((incident) => (
              <article key={incident.id} className="st-panel st-incident">
                <p className="st-row__name">{incident.title}</p>
                <ul className="st-list st-row__desc mt-3">
                  {incident.updates.map((update) => (
                    <li key={update.at}>
                      <span className="font-medium capitalize">{update.status}</span> ·{" "}
                      <time dateTime={update.at}>{formatUtc(update.at)}</time> — {update.message}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
            <p className="t-muted mt-4">{incidentsNote}</p>
          </div>
        )}
      </section>

      <p className="st-checked">
        Checked live at{" "}
        <time dateTime={snapshot.checkedAt.toISOString()}>
          {snapshot.checkedAt.toISOString().replace("T", " ").slice(0, 19)} UTC
        </time>
        . Each component&apos;s public URL is requested directly; results refresh every 30 seconds.
      </p>
    </div>
  );
}
