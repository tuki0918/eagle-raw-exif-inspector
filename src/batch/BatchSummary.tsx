import { t } from "@/batch/i18n";
import type { BatchOutcome, BatchProgress } from "@/batch/runBatch";
import { MAX_TAG_VALUE_LENGTH } from "@/utils/fieldTags";
import { TriangleAlert } from "lucide-react";
import type { RefObject } from "react";

const TILE =
  "flex h-[26px] flex-1 items-baseline gap-1.5 rounded border border-(--border) bg-(--surface) px-2 pt-[5px]";

const TileContent = ({
  label,
  value,
  className = "",
}: { label: string; value: number; className?: string }) => (
  <>
    <span className={`text-[13px] font-semibold tabular-nums ${className}`}>
      {value.toLocaleString()}
    </span>
    <span className="text-[11px] text-(--muted)">{label}</span>
  </>
);

/**
 * Updated / skipped / errors in one row, the same while running and after. The
 * sr-only counter sentence carries the numbers, so plain tiles are hidden from
 * assistive tech; the Errors tile becomes a button that jumps to the error list.
 */
export const CounterTiles = ({
  progress,
  onShowErrors,
}: {
  progress: BatchProgress;
  onShowErrors: () => void;
}) => (
  <div className="flex gap-2">
    <div className={TILE} aria-hidden="true">
      <TileContent label={t("tileUpdated")} value={progress.updated} />
    </div>
    <div className={TILE} aria-hidden="true">
      <TileContent label={t("tileSkipped")} value={progress.skipped} />
    </div>
    {progress.errors > 0 ? (
      <button
        type="button"
        onClick={onShowErrors}
        aria-label={t("showErrors", { count: progress.errors })}
        className={`${TILE} text-left hover:border-(--danger) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-text)`}
      >
        <TileContent
          label={t("tileErrors")}
          value={progress.errors}
          className="text-(--danger)"
        />
      </button>
    ) : (
      <div className={TILE} aria-hidden="true">
        <TileContent
          label={t("tileErrors")}
          value={0}
          className="text-(--muted)"
        />
      </div>
    )}
  </div>
);

const FieldNote = ({ children }: { children: string }) => (
  <span className="mt-0.5 flex items-center gap-1 text-(--warn)">
    <TriangleAlert size={12} aria-hidden="true" />
    {children}
  </span>
);

/** Per-field matches and errors of the latest run. */
export const RunDetails = ({
  names,
  progress,
  outcome,
  errorsRef,
}: {
  names: string[];
  progress: BatchProgress;
  outcome: BatchOutcome | null;
  errorsRef: RefObject<HTMLElement | null>;
}) => (
  <section className="space-y-2" aria-label={t("summary")}>
    <h2 className="text-[13px] font-semibold">{t("summary")}</h2>
    <table className="w-full border-collapse">
      <thead className="text-[11px] text-(--muted)">
        <tr>
          <th className="py-0.5 text-left font-normal">{t("fieldColumn")}</th>
          <th className="py-0.5 text-right font-normal">
            {t("matchesColumn")}
          </th>
        </tr>
      </thead>
      <tbody>
        {names.map((name) => {
          const matches = progress.fieldMatches[name] ?? 0;
          const tooLong = progress.fieldTooLong[name] ?? 0;
          return (
            <tr key={name} className="border-t border-(--border) align-top">
              <td className="break-all py-0.5 pr-2">
                <span className="font-mono">{name}</span>
                {tooLong > 0 && outcome !== null ? (
                  <FieldNote>
                    {t("fieldTooLong", {
                      count: tooLong,
                      limit: MAX_TAG_VALUE_LENGTH,
                    })}
                  </FieldNote>
                ) : null}
              </td>
              <td className="py-0.5 text-right tabular-nums">
                {matches.toLocaleString()}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
    {progress.errors > 0 ? (
      <section
        ref={errorsRef}
        tabIndex={-1}
        aria-labelledby="batch-errors-title"
        className="space-y-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-text)"
      >
        <h3 id="batch-errors-title" className="font-semibold text-(--danger)">
          {t("errorList")}
        </h3>
        <ul className="max-h-40 overflow-y-auto rounded border border-(--border) bg-(--surface) px-2 py-1">
          {progress.errorDetails.map((error, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows never reorder
            <li key={index} className="break-all">
              {error.name} — {error.message}
            </li>
          ))}
          {progress.errors > progress.errorDetails.length ? (
            <li>
              {t("moreErrors", {
                count: progress.errors - progress.errorDetails.length,
              })}
            </li>
          ) : null}
        </ul>
      </section>
    ) : null}
  </section>
);
