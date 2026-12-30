import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isLoading: boolean;
}

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  isLoading,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isLoading && value.trim()) {
        onSubmit();
      }
    }
  };

  const canSend = value.trim().length > 0 && !isLoading;

  return (
    <div className="shrink-0 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6] to-[#FAF9F6]/80 px-3 pb-3 pt-2 sm:px-6 sm:pb-5 dark:from-[#121413] dark:via-[#121413] dark:to-[#121413]/80">
      <div className="mx-auto max-w-3xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) onSubmit();
          }}
          className="relative flex items-end gap-2 rounded-2xl border border-[#DFDBD2] bg-white p-2 pl-4 shadow-[0_2px_10px_rgba(26,25,22,0.04)] transition-colors focus-within:border-[#1B4332] dark:border-[#2C312E] dark:bg-[#191C1A] dark:shadow-none dark:focus-within:border-[#52B788]"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask CampusGenie a question…"
            aria-label="Message CampusGenie"
            className="campus-scroll min-h-[40px] max-h-40 w-full resize-none bg-transparent py-2 text-[15px] leading-relaxed text-[#1A1916] placeholder:text-[#7A766E] focus:outline-none dark:text-[#F2F0EB] dark:placeholder:text-[#8C8980]"
          />

          <div className="shrink-0 pb-0.5">
            {isLoading ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A1916] text-white transition-colors hover:bg-[#33312B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#F2F0EB] dark:text-[#121413] dark:hover:bg-[#D9D6CE]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
                  canSend
                    ? 'bg-[#1B4332] text-white hover:bg-[#143326] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]'
                    : 'cursor-not-allowed bg-[#ECE9E0] text-[#9E9A91] dark:bg-[#252A27] dark:text-[#5E635F]'
                }`}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        <p className="mt-2 text-center text-[11px] text-[#7A766E] dark:text-[#8C8980]">
          Chats may be reviewed by the college admin.
        </p>
      </div>
    </div>
  );
}
