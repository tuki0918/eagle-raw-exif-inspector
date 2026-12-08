import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface CopyButtonProps {
  onCopy: () => Promise<void>;
  label: string;
}

const CopyButton = ({ onCopy, label }: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const handleCopy = async () => {
    try {
      await onCopy();
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1000);
    } catch {
      alert(i18next.t("message.copyFailed"));
    }
  };

  const currentLabel = copied ? i18next.t("message.copied") : label;

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`shrink-0 rounded p-1 transition-colors hover:bg-gray-200 dark:hover:bg-gray-700 ${
        copied ? "text-green-500" : "text-gray-400 dark:text-gray-500"
      }`}
      title={currentLabel}
      aria-label={currentLabel}
    >
      {copied ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
};

export default CopyButton;
