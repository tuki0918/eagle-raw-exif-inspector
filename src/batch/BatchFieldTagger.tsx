import { CounterTiles, RunDetails } from "@/batch/BatchSummary";
import { t } from "@/batch/i18n";
import {
  type BatchOutcome,
  type BatchProgress,
  type BatchScope,
  SUPPORTED_EXTENSIONS,
  type StopReason,
  enumerateTargets,
  runBatch,
} from "@/batch/runBatch";
import { readMetadataForBatch } from "@/utils/exif";
import { parseFieldNames } from "@/utils/fieldTags";
import {
  CircleCheck,
  CircleStop,
  CircleX,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const FIELDS_STORAGE_KEY = "batchFieldTagger.fields";
export const DEFAULT_FIELDS = "Software\nSource";
const ANNOUNCE_INTERVAL_MS = 1000;
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-text)";

/** Advisory item count per scope; Run-time enumeration stays authoritative. */
type Estimate = number | "counting" | "unknown";
type Counts = Record<BatchScope, Estimate>;
type Phase = "idle" | "enumerating" | "confirm" | "running" | "stopping";
type Tone = "busy" | "ok" | "warn" | "danger" | "neutral";
type Notice = { tone: Tone; text: string };
type Run = {
  names: string[];
  progress: BatchProgress;
  outcome: BatchOutcome | null;
};
type Status = Notice & { key: string };

const TONE_TEXT: Record<Tone, string> = {
  busy: "",
  ok: "text-(--ok)",
  warn: "text-(--warn)",
  danger: "text-(--danger)",
  neutral: "text-(--muted)",
};
const TONE_BAR: Record<Tone, string> = {
  busy: "bg-(--accent-text)",
  ok: "bg-(--ok)",
  warn: "bg-(--warn)",
  danger: "bg-(--danger)",
  neutral: "bg-(--muted)",
};
const TONE_ICON = {
  busy: LoaderCircle,
  ok: CircleCheck,
  warn: TriangleAlert,
  danger: CircleX,
  neutral: CircleStop,
} as const;

/** A saved value wins, even an empty one; the default applies only when nothing was saved. */
function readStoredFields(): string {
  try {
    return localStorage.getItem(FIELDS_STORAGE_KEY) ?? DEFAULT_FIELDS;
  } catch {
    return DEFAULT_FIELDS;
  }
}

function storeFields(value: string) {
  try {
    localStorage.setItem(FIELDS_STORAGE_KEY, value);
  } catch {
    // Persisting the field list is a convenience only.
  }
}

const countRequests: Record<BatchScope, () => Promise<number>> = {
  selected: () => eagle.item.countSelected(),
  library: async () => {
    const perExt = await Promise.all(
      SUPPORTED_EXTENSIONS.map((ext) => eagle.item.count({ ext })),
    );
    return perExt.reduce((sum, n) => sum + n, 0);
  },
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isStopReason(value: unknown): value is StopReason {
  return value === "stopped" || value === "libraryChanged";
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function counterText(progress: BatchProgress): string {
  return t("counters", {
    processed: progress.processed,
    total: progress.total,
    updated: progress.updated,
    skipped: progress.skipped,
    errors: progress.errors,
  });
}

/**
 * Eagle's own message box. Cancel is button 0 so Escape cancels even if Eagle
 * ignores `cancelId` (Electron then answers 0). A whole-library run defaults to
 * Cancel so a stray Enter cannot start it.
 */
async function confirmRun(count: number, scope: BatchScope): Promise<boolean> {
  const CANCEL = 0;
  const ADD = 1;
  const { response } = await eagle.dialog.showMessageBox({
    type: "question",
    title: i18next.t("manifest.app.name"),
    message: t("confirmMessage", { count }),
    detail: t("confirmNote"),
    buttons: [t("cancel"), t("confirmAction", { count })],
    cancelId: CANCEL,
    defaultId: scope === "library" ? CANCEL : ADD,
  });
  return response === ADD;
}

function statusOf(
  phase: Phase,
  run: Run | null,
  notice: Notice | null,
): Status | null {
  const progress = run?.progress;
  switch (phase) {
    case "enumerating":
      return { key: phase, tone: "busy", text: t("statusEnumerating") };
    case "confirm":
      return { key: phase, tone: "busy", text: t("statusConfirm") };
    case "stopping":
      return { key: phase, tone: "busy", text: t("stopping") };
    case "running":
      return {
        key: phase,
        tone: "busy",
        text: progress
          ? t("statusRunning", {
              processed: progress.processed,
              total: progress.total,
            })
          : "",
      };
    case "idle":
      if (notice) return { key: `notice-${notice.text}`, ...notice };
      if (!run?.outcome || !progress) return null;
      if (run.outcome === "completed") {
        return progress.errors > 0
          ? {
              key: "done",
              tone: "warn",
              text: t("statusCompleteErrors", { errors: progress.errors }),
            }
          : {
              key: "done",
              tone: "ok",
              text: t("statusComplete", { processed: progress.processed }),
            };
      }
      return {
        key: "done",
        tone: "neutral",
        text: t(
          run.outcome === "libraryChanged" ? "stoppedLibrary" : "stopped",
          {
            processed: progress.processed,
            total: progress.total,
          },
        ),
      };
  }
}

const StatusLine = ({ status, final }: { status: Status; final: boolean }) => {
  const Icon = TONE_ICON[status.tone];
  return (
    <p
      key={status.key}
      data-testid="status"
      data-tone={status.tone}
      role={final ? (status.tone === "danger" ? "alert" : "status") : undefined}
      className={`batch-fade-in flex items-center gap-1.5 ${TONE_TEXT[status.tone]}`}
    >
      <Icon
        size={14}
        aria-hidden="true"
        className={`shrink-0 ${status.tone === "busy" ? "motion-safe:animate-spin" : ""}`}
      />
      <span className="break-all">{status.text}</span>
    </p>
  );
};

const ProgressBar = ({
  progress,
  tone,
  indeterminate,
}: {
  progress: BatchProgress | undefined;
  tone: Tone;
  indeterminate: boolean;
}) => {
  const total = progress?.total ?? 0;
  const processed = progress?.processed ?? 0;
  const percent = total > 0 ? (processed / total) * 100 : 0;
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: a progressbar is a read-only status widget, not a control
    <div
      role="progressbar"
      aria-label={t("progressLabel")}
      aria-valuemin={0}
      aria-valuemax={indeterminate ? undefined : total}
      aria-valuenow={indeterminate ? undefined : processed}
      aria-valuetext={
        indeterminate ? undefined : t("progressValue", { processed, total })
      }
      className="h-1.5 w-full overflow-hidden rounded-full bg-(--border)"
    >
      <div
        className={`h-full rounded-full ${TONE_BAR[tone]} ${
          indeterminate
            ? "w-full opacity-60 motion-safe:animate-pulse"
            : "transition-[width] duration-150 motion-reduce:transition-none"
        }`}
        style={indeterminate ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
};

const BatchFieldTagger = () => {
  const [fieldsText, setFieldsText] = useState(readStoredFields);
  const [scope, setScope] = useState<BatchScope>("selected");
  const [counts, setCounts] = useState<Counts>({
    selected: "counting",
    library: "counting",
  });
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState<Run | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const lastAnnounceRef = useRef(0);
  const actionButtonRef = useRef<HTMLButtonElement>(null);
  const fieldsRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const errorsRef = useRef<HTMLElement>(null);
  const launcherRef = useRef<HTMLElement | null>(null);
  const countRequestRef = useRef(0);
  const [moreBelow, setMoreBelow] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const names = parseFieldNames(fieldsText);
  const busy = phase !== "idle";
  const count = counts[scope];
  const blockedReason =
    names.length === 0
      ? t("runNeedsFields")
      : count === "counting"
        ? t("runCounting")
        : count === 0
          ? t("runNoItems")
          : null;

  /**
   * Re-counts each scope on its own: a failed count becomes "unknown" (Run stays
   * available) without touching the other scope, and only the latest request may
   * write. The previous estimate stays visible meanwhile, so a recount never
   * disables Run under the user's focus; `reset` is for a library switch.
   */
  const refreshCounts = useCallback((reset = false) => {
    const request = ++countRequestRef.current;
    if (reset) setCounts({ selected: "counting", library: "counting" });
    for (const scope of ["selected", "library"] as const) {
      const apply = (value: number | "unknown") => {
        if (request === countRequestRef.current) {
          setCounts((current) => ({ ...current, [scope]: value }));
        }
      };
      countRequests[scope]().then(apply, () => apply("unknown"));
    }
  }, []);

  const onLibraryChanged = useRef(() => {});
  onLibraryChanged.current = () => {
    controllerRef.current?.abort("libraryChanged");
    refreshCounts(true);
  };

  useEffect(() => {
    refreshCounts();
    eagle.onLibraryChanged(() => onLibraryChanged.current());
  }, [refreshCounts]);

  // The selection may have changed in Eagle while this window was in the background.
  useEffect(() => {
    const onFocus = () => {
      if (phaseRef.current === "idle") refreshCounts();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshCounts]);

  // Inputs are disabled while busy; keep keyboard focus on Stop instead of losing it,
  // and give it back to the control that started the run (or Run) once idle.
  useEffect(() => {
    if (phase === "enumerating" || phase === "running") {
      actionButtonRef.current?.focus();
    } else if (phase === "idle" && launcherRef.current) {
      const candidates = [
        launcherRef.current,
        actionButtonRef.current,
        fieldsRef.current,
      ];
      launcherRef.current = null;
      candidates
        .find((el) => el?.isConnected && !el.matches(":disabled"))
        ?.focus();
    }
  }, [phase]);

  const scrollToErrors = useCallback((focus: boolean) => {
    const errors = errorsRef.current;
    if (!errors) return;
    errors.scrollIntoView({
      block: "nearest",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
    if (focus) errors.focus({ preventScroll: true });
  }, []);

  // Errors are what users most need after a run; bring the list into view. This
  // runs after focus is restored, so if focus went back into the scroll area (the
  // field list, say), it follows to the errors instead of being
  // left scrolled out of sight.
  useEffect(() => {
    if (!run?.outcome || run.progress.errors === 0) return;
    scrollToErrors(
      contentRef.current?.contains(document.activeElement) ?? false,
    );
  }, [run, scrollToErrors]);

  // Fade the bottom edge of the scroll area while more content sits below it.
  useEffect(() => {
    const area = scrollRef.current;
    const content = contentRef.current;
    if (!area || !content) return;
    // Ignore the content's own 16px bottom padding.
    const update = () =>
      setMoreBelow(area.scrollHeight - area.scrollTop - area.clientHeight > 16);
    const observer = new ResizeObserver(update);
    observer.observe(area);
    observer.observe(content);
    area.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      area.removeEventListener("scroll", update);
    };
  }, []);

  const handleFieldsChange = (value: string) => {
    setFieldsText(value);
    storeFields(value);
  };

  const handleRun = async () => {
    if (busy || blockedReason) return;
    launcherRef.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    const runNames = names;
    const runScope = scope;
    setNotice(null);
    setPhase("enumerating");
    // Bind the run to the library open now, before any id is listed.
    const libraryPath = eagle.library.path;
    const isSameLibrary = () => eagle.library.path === libraryPath;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const ids = await enumerateTargets(
        eagle.item,
        runScope,
        controller.signal,
        isSameLibrary,
      ).catch((error: unknown) => {
        throw isStopReason(error)
          ? error
          : new Error(`${t("enumerationFailed")} ${describe(error)}`);
      });
      if (ids.length === 0) {
        setNotice({ tone: "warn", text: t("noTargets") });
        return;
      }

      setPhase("confirm");
      const confirmed = await confirmRun(ids.length, runScope);
      // The native dialog cannot be closed from here, so recheck once it returns.
      if (!isSameLibrary()) throw "libraryChanged";
      if (controller.signal.aborted) throw controller.signal.reason;
      if (!confirmed) return;

      lastAnnounceRef.current = 0;
      setPhase("running");
      const result = await runBatch({
        ids,
        names: runNames,
        api: eagle.item,
        readMetadata: readMetadataForBatch,
        signal: controller.signal,
        isSameLibrary,
        onProgress: (progress) => {
          setRun({ names: runNames, progress, outcome: null });
          const now = Date.now();
          if (now - lastAnnounceRef.current >= ANNOUNCE_INTERVAL_MS) {
            lastAnnounceRef.current = now;
            setAnnouncement(counterText(progress));
          }
        },
      });
      setRun({ names: runNames, ...result });
      setAnnouncement(counterText(result.progress));
    } catch (error) {
      setNotice(
        isStopReason(error)
          ? {
              tone: "neutral",
              text: t(
                error === "libraryChanged" ? "libraryChanged" : "cancelled",
              ),
            }
          : { tone: "danger", text: describe(error) },
      );
    } finally {
      controllerRef.current = null;
      setPhase("idle");
      refreshCounts();
    }
  };

  const handleStop = () => {
    controllerRef.current?.abort("stopped");
    setPhase("stopping");
  };

  const countLabel = (value: Estimate) =>
    value === "counting"
      ? t("counting")
      : value === "unknown"
        ? t("countUnknown")
        : t("itemCount", { count: value });
  const runLabel =
    typeof count === "number"
      ? t(scope === "selected" ? "runSelected" : "runLibrary", { count })
      : t("run");
  const runHint =
    blockedReason ?? (count === "unknown" ? t("runCountUnknown") : null);
  const progress = run?.progress;
  const status = statusOf(phase, run, notice);
  // The latest run's bar and tiles, hidden while a new run is being prepared or a notice replaces it.
  const showRun =
    progress !== undefined &&
    phase !== "enumerating" &&
    phase !== "confirm" &&
    !notice;

  return (
    <div className="item-label flex h-screen flex-col text-[12px]">
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="h-full overflow-y-auto">
          <div ref={contentRef} className="space-y-4 p-4">
            <div>
              <h1 className="sr-only">{t("title")}</h1>
              <p className="text-(--muted)">{t("description")}</p>
            </div>

            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor="batch-fields"
                  className="text-[13px] font-semibold"
                >
                  {t("fieldsLabel")}
                </label>
                {fieldsText !== DEFAULT_FIELDS ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleFieldsChange(DEFAULT_FIELDS)}
                    className={`rounded text-[11px] text-(--accent-text) hover:underline disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    {t("resetFields")}
                  </button>
                ) : null}
              </div>
              <textarea
                ref={fieldsRef}
                id="batch-fields"
                rows={3}
                value={fieldsText}
                disabled={busy}
                onChange={(e) => handleFieldsChange(e.target.value)}
                placeholder={DEFAULT_FIELDS}
                className="block min-h-[4.5em] w-full resize-y rounded border border-(--border) bg-(--surface) px-2 py-1 font-mono focus-visible:outline-2 focus-visible:outline-(--accent-text) disabled:opacity-60"
              />
            </div>

            <fieldset className="space-y-1" disabled={busy}>
              <legend className="mb-1 text-[13px] font-semibold">
                {t("target")}
              </legend>
              {(["selected", "library"] as const).map((value) => (
                <label key={value} className="flex w-fit items-center gap-2">
                  <input
                    type="radio"
                    name="batch-scope"
                    value={value}
                    checked={scope === value}
                    onChange={() => setScope(value)}
                    className={`accent-(--accent-text) ${FOCUS_RING}`}
                  />
                  <span>
                    {t(
                      value === "selected" ? "targetSelected" : "targetLibrary",
                    )}{" "}
                    ({countLabel(counts[value])})
                  </span>
                </label>
              ))}
              <p className="text-[11px] text-(--muted)">{t("tryFirst")}</p>
            </fieldset>

            {run && progress ? (
              <RunDetails
                names={run.names}
                progress={progress}
                outcome={run.outcome}
                errorsRef={errorsRef}
              />
            ) : null}
          </div>
        </div>
        {moreBelow ? (
          <div
            data-testid="more-below"
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-(--window-bg) to-transparent"
          />
        ) : null}
      </div>

      <div className="space-y-2 border-t border-(--border) p-4">
        {status ? (
          <StatusLine status={status} final={phase === "idle"} />
        ) : null}
        {phase === "enumerating" || showRun ? (
          <ProgressBar
            progress={progress}
            tone={status?.tone ?? "busy"}
            indeterminate={phase === "enumerating" || phase === "stopping"}
          />
        ) : null}
        {showRun ? (
          <>
            <CounterTiles
              progress={progress}
              onShowErrors={() => scrollToErrors(true)}
            />
            <p className="sr-only" data-testid="counters">
              {counterText(progress)}
            </p>
          </>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        {busy ? (
          <button
            ref={actionButtonRef}
            type="button"
            onClick={handleStop}
            disabled={phase === "stopping" || phase === "confirm"}
            className={`h-[30px] w-full rounded border border-(--border) px-3 font-medium hover:border-(--danger) hover:text-(--danger) disabled:opacity-50 disabled:hover:border-(--border) disabled:hover:text-inherit ${FOCUS_RING}`}
          >
            {t("stop")}
          </button>
        ) : (
          <>
            <button
              ref={actionButtonRef}
              type="button"
              onClick={handleRun}
              disabled={blockedReason !== null}
              aria-describedby={runHint ? "batch-run-reason" : undefined}
              className={`flex h-[30px] w-full items-center justify-center rounded bg-(--accent) px-3 font-medium text-white disabled:opacity-50 ${FOCUS_RING}`}
            >
              <span className="truncate">{runLabel}</span>
            </button>
            {runHint ? (
              <p id="batch-run-reason" className="text-[11px] text-(--muted)">
                {runHint}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};

export default BatchFieldTagger;
