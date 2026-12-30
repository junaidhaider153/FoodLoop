"use client";

import { useAuth } from "@/hooks/use-auth";
import { useExports } from "@/hooks/use-exports";

export default function ExportsPage() {
  const { user, loading: authLoading } = useAuth();
  const ex = useExports(Boolean(user));

  if (authLoading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">PFA Schedule I/II Export &amp; Completed Impact</h1>
        <button
          type="button"
          disabled={ex.downloading}
          data-testid="exports-download-csv"
          onClick={() => void ex.downloadCsv()}
          className="border px-3 py-1 font-medium"
        >
          {ex.downloading ? "Preparing CSV..." : "Download Schedule I/II CSV"}
        </button>
      </header>

      {ex.preview && (
        <p data-testid="exports-gazette-notice" className="border p-2 text-xs">
          {ex.preview.disclaimer}
        </p>
      )}

      <section aria-label="Date range filters" className="space-y-3 border p-3">
        <div className="flex flex-wrap gap-2">
          {ex.presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`exports-preset-${preset.id}`}
              onClick={() => ex.applyPreset(preset)}
              className="border px-2 py-1 text-xs"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="block">
            <span>From (PKT Date)</span>
            <input
              type="date"
              data-testid="exports-from"
              value={ex.from}
              onChange={(e) => ex.setFrom(e.target.value)}
              className="mt-1 w-full border p-1"
            />
          </label>
          <label className="block">
            <span>To (PKT Date, inclusive)</span>
            <input
              type="date"
              data-testid="exports-to"
              value={ex.to}
              onChange={(e) => ex.setTo(e.target.value)}
              className="mt-1 w-full border p-1"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              disabled={ex.loading}
              data-testid="exports-refresh"
              onClick={() => void ex.refresh()}
              className="border px-3 py-1 text-xs"
            >
              Refresh Report
            </button>
          </div>
        </div>
      </section>

      {ex.error && (
        <p role="alert" data-testid="exports-error" className="border p-2">
          {ex.error}
        </p>
      )}
      {ex.notice && (
        <p role="status" data-testid="exports-notice" className="border p-2">
          {ex.notice}
        </p>
      )}

      <section className="space-y-2 border p-3">
        <h2 className="font-semibold">
          Completed-Only Rescued Totals by Unit (
          <span data-testid="exports-completed-count">
            {ex.impact?.completedReservationsCount ?? 0}
          </span>{" "}
          completed rescues)
        </h2>
        <p className="text-xs">
          {ex.impact?.unitIntegrityNote ??
            "Incompatible units are never summed into a single figure."}
        </p>

        {ex.loading ? (
          <p>Loading totals...</p>
        ) : !ex.impact || ex.impact.totalsByUnit.length === 0 ? (
          <p data-testid="exports-impact-empty">No completed rescues in this date range.</p>
        ) : (
          <table data-testid="exports-impact-table" className="w-full border-collapse border text-left text-xs">
            <thead>
              <tr>
                <th className="border p-2">Quantity Unit</th>
                <th className="border p-2">Total Collected (COMPLETED only)</th>
                <th className="border p-2">Completed Rescues</th>
              </tr>
            </thead>
            <tbody>
              {ex.impact.totalsByUnit.map((row) => (
                <tr key={row.quantityUnit} data-testid={`exports-unit-row-${row.quantityUnit}`}>
                  <td className="border p-2 font-medium">{row.quantityUnit}</td>
                  <td className="border p-2">{row.totalCollected}</td>
                  <td className="border p-2">{row.completedReservationsCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="space-y-2 border p-3">
        <h2 className="font-semibold">
          Schedule I/II Records Preview (
          <span data-testid="exports-preview-count">{ex.preview?.rowCount ?? 0}</span> rows)
        </h2>
        {ex.preview && ex.preview.rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border text-left text-xs">
              <thead>
                <tr>
                  {ex.preview.columns.map((col) => (
                    <th key={col} className="border p-1 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ex.preview.rows.slice(0, 25).map((row, idx) => (
                  <tr key={idx}>
                    {ex.preview!.columns.map((col) => (
                      <td key={col} className="border p-1 whitespace-nowrap">
                        {row[col]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs">No completed records in this date window.</p>
        )}
      </section>
    </main>
  );
}
