import type { NovelAICaptionSet, NovelAIPromptCaptions } from "@/lib/novelai";
import { useState } from "react";
import CopyButton from "./CopyButton";

type PromptKind = keyof NovelAIPromptCaptions;

const promptKinds: Array<{ kind: PromptKind; label: string }> = [
  { kind: "positive", label: "BASE" },
  { kind: "negative", label: "NEGATIVE" },
];

const copyText = (text: string) => () => navigator.clipboard.writeText(text);

const copyLabel = (name: string) =>
  `${i18next.t("message.copyFieldValue")}: ${name}`;

const PromptKindToggle = ({
  title,
  value,
  onChange,
}: {
  title: string;
  value: PromptKind;
  onChange: (kind: PromptKind) => void;
}) => (
  <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded bg-black/10 dark:bg-white/10">
    {promptKinds.map(({ kind, label }) => {
      const isActive = value === kind;
      return (
        <button
          key={kind}
          type="button"
          aria-pressed={isActive}
          aria-label={`${title}: ${label}`}
          onClick={() => onChange(kind)}
          className={`flex h-6 items-center justify-center px-2 text-xs leading-none font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${
            isActive
              ? "bg-blue-500 text-white"
              : "text-gray-500 hover:bg-black/10 dark:text-gray-400 dark:hover:bg-white/10"
          }`}
        >
          {label}
        </button>
      );
    })}
  </div>
);

const CaptionCard = ({ name, text }: { name: string; text: string }) => (
  <div className="flex items-start justify-between gap-2 rounded-md border border-black/10 py-1.5 pr-1.5 pl-3 dark:border-white/10">
    <span className="min-w-0 py-0.5 leading-5 whitespace-pre-wrap break-all">
      {text}
    </span>
    {/* Keep the button's space when empty so the card keeps one-line height */}
    <div className={`flex ${text === "" ? "invisible" : ""}`}>
      <CopyButton onCopy={copyText(text)} label={copyLabel(name)} />
    </div>
  </div>
);

const CaptionSection = ({
  title,
  itemName,
  captions,
  pick,
  showCount = false,
}: {
  title: string;
  itemName: string;
  captions: NovelAIPromptCaptions;
  pick: (set: NovelAICaptionSet) => string[];
  showCount?: boolean;
}) => {
  const [kind, setKind] = useState<PromptKind>("positive");
  const values = pick(captions[kind]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="font-mono text-xs font-semibold text-gray-600 dark:text-gray-300">
          {title}
        </h3>
        {showCount && (
          <span className="rounded-full bg-black/10 px-1.5 text-[10px] leading-4 font-medium text-gray-600 dark:bg-white/15 dark:text-gray-300">
            {values.length}
          </span>
        )}
        <span
          aria-hidden="true"
          className="h-px flex-1 bg-black/10 dark:bg-white/10"
        />
        <PromptKindToggle title={title} value={kind} onChange={setKind} />
      </div>
      {values.length > 0 ? (
        values.map((text, index) => (
          <CaptionCard
            // Keyed by kind and text too, so switching BASE/NEGATIVE or changing
            // the value remounts the card and clears the copy button's state.
            key={`${kind}:${index}:${text}`}
            name={itemName}
            text={text}
          />
        ))
      ) : (
        <div className="px-3 py-1.5 text-gray-400 dark:text-gray-500">—</div>
      )}
    </div>
  );
};

const pickBaseCaption = ({ baseCaption }: NovelAICaptionSet) =>
  baseCaption === null ? [] : [baseCaption];
const pickCharCaptions = ({ charCaptions }: NovelAICaptionSet) => charCaptions;

const NovelAIPromptPanel = ({
  captions,
}: {
  captions: NovelAIPromptCaptions;
}) => (
  <section aria-label="NovelAI" className="mb-2 flex flex-col">
    <div className="item-value flex flex-col gap-4 rounded-md px-4 py-3 text-sm">
      <CaptionSection
        title="Prompt"
        itemName="base_caption"
        captions={captions}
        pick={pickBaseCaption}
      />
      <CaptionSection
        title="Characters"
        itemName="char_caption"
        captions={captions}
        pick={pickCharCaptions}
        showCount
      />
    </div>
  </section>
);

export default NovelAIPromptPanel;
