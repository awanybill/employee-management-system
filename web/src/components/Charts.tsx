export type BarRow = { label: string; value: number };

/** Bars are sized from the values passed in. This component does not invent series. */
export function BarList({
  title,
  note,
  rows,
  empty,
}: {
  title: string;
  note?: string;
  rows: BarRow[];
  empty: string;
}) {
  const numeric = rows.map((row) => ({ label: row.label, value: Number(row.value) }));
  const max = numeric.reduce((highest, row) => Math.max(highest, Number.isFinite(row.value) ? row.value : 0), 0);
  return (
    <article className="panel chart-panel">
      <header className="panel-head">
        <h2>{title}</h2>
        {note ? <p className="muted">{note}</p> : null}
      </header>
      {numeric.length === 0 ? <p className="empty">{empty}</p> : (
        <ul className="bars">
          {numeric.map((row) => (
            <li key={row.label}>
              <div className="bar-meta">
                <span>{row.label}</span>
                <strong>{Number.isFinite(row.value) ? row.value : '—'}</strong>
              </div>
              <div className="bar-track" aria-hidden="true">
                <span style={{ width: max > 0 && Number.isFinite(row.value) ? `${(row.value / max) * 100}%` : '0%' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
