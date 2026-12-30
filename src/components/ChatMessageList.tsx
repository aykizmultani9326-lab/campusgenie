import { useEffect, useRef, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { ChatMessage } from '../utils/chat';
import { CampusLogo } from './CampusLogo';
import { FormattedMessage } from './FormattedMessage';

interface ChatMessageListProps {
  studentName: string;
  messages: ChatMessage[];
  isLoading: boolean;
  errorMessage: string | null;
  onRetryLast: () => void;
  onRegenerate: () => void;
}

export function ChatMessageList({
  studentName,
  messages,
  isLoading,
  errorMessage,
  onRetryLast,
  onRegenerate,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isLoading]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (messages.length === 0 && !isLoading) {
    return (
      <div className="campus-scroll flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center text-center">
          <div className="mb-4 flex justify-center">
            <CampusLogo size="lg" />
          </div>
          <h1
            className="mx-auto max-w-xl text-2xl font-semibold tracking-tight text-[#1A1916] sm:text-[32px] sm:leading-[1.2] dark:text-[#F5F3EE]"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            Hello {studentName}, how can I help you?
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#64615A] sm:text-[15px] dark:text-[#A3A098]">
            Ask questions about uploaded college documents, course fees, or subjects listed in an uploaded syllabus.
          </p>
        </div>
      </div>
    );
  }

  const lastAssistantIdx = [...messages]
    .reverse()
    .findIndex((m) => m.role === 'assistant');
  const latestAssistantId =
    lastAssistantIdx >= 0 ? messages[messages.length - 1 - lastAssistantIdx].id : null;

  return (
    <div
      className="campus-scroll flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-7"
      data-testid="chat-message-list"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] sm:max-w-[76%] rounded-2xl rounded-br-sm bg-[#EBE7DF] px-4 py-3 text-[15px] leading-relaxed text-[#1A1916] dark:bg-[#232724] dark:text-[#F2F0EB]">
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              </div>
            );
          }

          const isLatestAssistant = msg.id === latestAssistantId;

          return (
            <div key={msg.id} className="group flex items-start gap-3 sm:gap-4">
              <CampusLogo size="sm" className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="mb-1 text-xs font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                  CampusGenie
                </div>
                <FormattedMessage content={msg.content} />
                <div className="mt-2.5 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.content)}
                    aria-label="Copy response"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#ECE9E0] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#1B4332] dark:text-[#74C69D]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  {isLatestAssistant && !isLoading && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      aria-label="Regenerate response"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#ECE9E0] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-start gap-3 sm:gap-4" aria-live="polite">
            <CampusLogo size="sm" className="mt-0.5" />
            <div className="pt-1">
              <div className="mb-1.5 text-xs font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                CampusGenie
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E0D8] bg-white px-3.5 py-2.5 dark:border-[#292D2A] dark:bg-[#191C1A]">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#1B4332] dark:bg-[#74C69D]" />
                <span
                  className="typing-dot h-1.5 w-1.5 rounded-full bg-[#1B4332] dark:bg-[#74C69D]"
                  style={{ animationDelay: '0.16s' }}
                />
                <span
                  className="typing-dot h-1.5 w-1.5 rounded-full bg-[#1B4332] dark:bg-[#74C69D]"
                  style={{ animationDelay: '0.32s' }}
                />
                <span className="sr-only">CampusGenie is typing</span>
              </div>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={onRetryLast}
              className="shrink-0 rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7F1D1D] dark:bg-[#DC2626] dark:hover:bg-[#B91C1C]"
            >
              Retry
            </button>
          </div>
        )}

        <div ref={bottomRef} className="h-1" />
      </div>
    </div>
  );
}
