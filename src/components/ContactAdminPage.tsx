import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Mail,
  MessageSquarePlus,
  Send,
} from 'lucide-react';
import {
  normalizeContactMessageStatus,
  type ContactMessage,
} from '../utils/chat';

interface ContactAdminPageProps {
  token: string;
  messages: ContactMessage[];
  isLoadingHistory: boolean;
  onMessageSent: (msg: ContactMessage) => void;
  onMarkReplyRead: (messageId: string) => void;
  onBackToChat: () => void;
  onSessionExpired: () => void;
}

function formatMessageDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBubbleTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ContactAdminPage({
  token,
  messages,
  isLoadingHistory,
  onMessageSent,
  onMarkReplyRead,
  onBackToChat,
  onSessionExpired,
}: ContactAdminPageProps) {
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [isComposing, setIsComposing] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedComplaint =
    messages.find((m) => m.id === selectedComplaintId) ?? null;

  const handleOpenNewComplaint = () => {
    setErrorMessage(null);
    setSentNotice(false);
    setIsComposing(true);
    setSelectedComplaintId(null);
  };

  const handleSelectComplaint = (item: ContactMessage) => {
    setIsComposing(false);
    setSentNotice(false);
    setErrorMessage(null);
    setSelectedComplaintId(item.id);
    if (item.replyMessage && item.replyReadByStudent === false) {
      onMarkReplyRead(item.id);
    }
  };

  const handleMobileBack = () => {
    setIsComposing(false);
    setSelectedComplaintId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSentNotice(false);

    if (!subject.trim() || !message.trim()) {
      setErrorMessage('Please enter both a subject and a message.');
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch('/api/contact-admin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject: subject.trim(),
          message: message.trim(),
        }),
      });

      if (res.status === 401) {
        onSessionExpired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not send message.');
      }

      const saved = data.message as ContactMessage | undefined;
      if (saved) {
        onMessageSent(saved);
        setSelectedComplaintId(saved.id);
      }
      setSubject('');
      setMessage('');
      setIsComposing(false);
      setSentNotice(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to send message right now.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const showMobileRightPane = isComposing || Boolean(selectedComplaint);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Action Bar (hidden on mobile when full-page right pane is active) */}
      <div
        className={`shrink-0 items-center justify-between gap-3 border-b border-[#E4E0D8] bg-[#FAF9F6] px-4 py-3 sm:px-6 dark:border-[#262A27] dark:bg-[#121413] ${
          showMobileRightPane ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to chat</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenNewComplaint}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white transition-colors hover:bg-[#143326] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>New Complaint</span>
        </button>
      </div>

      {/* WhatsApp Web–style Split View */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Column: Complaints List + Total Count */}
        <section
          aria-label="My complaints"
          className={`min-h-0 w-full flex-col border-r border-[#E4E0D8] bg-white md:w-[340px] lg:w-[370px] md:shrink-0 dark:border-[#262A27] dark:bg-[#171A18] ${
            showMobileRightPane ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#E4E0D8] px-4 py-3 dark:border-[#262A27]">
            <h2
              data-testid="student-complaints-count"
              className="text-xs font-semibold uppercase tracking-wide text-[#64615A] dark:text-[#9C9990]"
            >
              My Complaints ({messages.length})
            </h2>
          </div>

          <div className="campus-scroll flex-1 overflow-y-auto">
            {isLoadingHistory && messages.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
                Loading complaints…
              </div>
            ) : messages.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-[#7A766E] dark:text-[#8C8980]">
                  You have not sent any complaints yet.
                </p>
                <button
                  type="button"
                  onClick={handleOpenNewComplaint}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#1B4332]/30 px-3.5 text-xs font-medium text-[#1B4332] hover:bg-[#ECFDF5] dark:border-[#52B788]/40 dark:text-[#74C69D] dark:hover:bg-[#14261D]"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>New Complaint</span>
                </button>
              </div>
            ) : (
              <ul
                className="divide-y divide-[#E4E0D8] dark:divide-[#262A27]"
                data-testid="student-sent-messages"
              >
                {messages.map((item) => {
                  const isSelected = !isComposing && selectedComplaintId === item.id;
                  const statusLabel = normalizeContactMessageStatus(item.status);
                  const statusColor =
                    statusLabel === 'Resolved'
                      ? 'text-[#1B4332] dark:text-[#74C69D]'
                      : statusLabel === 'Replied'
                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                      : 'text-[#B45309] dark:text-[#FBBF24]';
                  const hasUnreadReply =
                    Boolean(item.replyMessage) && item.replyReadByStudent === false;
                  const seenByAdmin = Boolean(item.seenByAdmin);

                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectComplaint(item)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`flex w-full items-start justify-between gap-2.5 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
                          isSelected
                            ? 'bg-[#E5E1D8]/70 dark:bg-[#232825]'
                            : 'hover:bg-[#FAF9F6] dark:hover:bg-[#1F2320]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                              {item.subject}
                            </span>
                            {hasUnreadReply && (
                              <span
                                data-testid={`new-reply-label-${item.id}`}
                                className="inline-flex items-center rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white"
                              >
                                New Reply
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#7A766E] dark:text-[#8C8980]">
                            <span className="tabular-nums">
                              {formatMessageDate(item.createdAt)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusColor}`}>
                              {statusLabel}
                            </span>
                            <span
                              className="inline-flex items-center"
                              title={seenByAdmin ? 'Seen by Admin' : 'Sent'}
                            >
                              {seenByAdmin ? (
                                <CheckCheck
                                  data-testid={`tick-seen-${item.id}`}
                                  className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]"
                                  aria-label="Seen by admin"
                                />
                              ) : (
                                <Check
                                  data-testid={`tick-sent-${item.id}`}
                                  className="h-3.5 w-3.5 text-[#8C8980] dark:text-[#7A7D77]"
                                  aria-label="Sent"
                                />
                              )}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right Pane: Gmail-style Compose OR WhatsApp Web Chat Screen */}
        <section
          aria-label="Complaint conversation"
          className={`min-h-0 flex-1 flex-col bg-[#F5F2EB]/60 dark:bg-[#121413] ${
            showMobileRightPane ? 'flex' : 'hidden md:flex'
          }`}
        >
          {isComposing ? (
            /* Gmail-style Compose Form (opens only when New Complaint is clicked) */
            <div className="campus-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-7">
              <div className="mx-auto max-w-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleMobileBack}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>
                </div>

                <div
                  data-testid="contact-compose-form"
                  className="overflow-hidden rounded-2xl border border-[#E4E0D8] bg-white shadow-[0_2px_12px_rgba(26,25,22,0.04)] dark:border-[#292D2A] dark:bg-[#191C1A] dark:shadow-none"
                >
                  <div className="flex items-center justify-between border-b border-[#E4E0D8] bg-[#F2F0EA] px-5 py-3.5 dark:border-[#262A27] dark:bg-[#202422]">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-[#1B4332] dark:text-[#74C69D]" />
                      <h2 className="text-sm font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                        New Message
                      </h2>
                    </div>
                  </div>

                  <form onSubmit={handleSubmit}>
                    <div className="flex items-center gap-3 border-b border-[#E4E0D8] px-5 py-3 dark:border-[#262A27]">
                      <label
                        htmlFor="contact-to"
                        className="w-16 shrink-0 text-xs font-medium text-[#7A766E] dark:text-[#8C8980]"
                      >
                        To
                      </label>
                      <input
                        id="contact-to"
                        type="text"
                        readOnly
                        value="Admin"
                        aria-readonly="true"
                        className="w-full bg-transparent text-sm font-medium text-[#1A1916] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    <div className="flex items-center gap-3 border-b border-[#E4E0D8] px-5 py-3 dark:border-[#262A27]">
                      <label
                        htmlFor="contact-subject"
                        className="w-16 shrink-0 text-xs font-medium text-[#7A766E] dark:text-[#8C8980]"
                      >
                        Subject
                      </label>
                      <input
                        id="contact-subject"
                        type="text"
                        required
                        maxLength={120}
                        value={subject}
                        onChange={(e) => {
                          setSubject(e.target.value);
                          setSentNotice(false);
                        }}
                        placeholder="Enter subject"
                        className="w-full bg-transparent text-sm text-[#1A1916] placeholder:text-[#8C8980] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    <div className="px-5 py-4">
                      <label htmlFor="contact-message" className="sr-only">
                        Message
                      </label>
                      <textarea
                        id="contact-message"
                        required
                        rows={7}
                        maxLength={4000}
                        value={message}
                        onChange={(e) => {
                          setMessage(e.target.value);
                          setSentNotice(false);
                        }}
                        placeholder="Write your message to Admin..."
                        className="campus-scroll w-full resize-y bg-transparent text-sm leading-relaxed text-[#1A1916] placeholder:text-[#8C8980] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    {errorMessage && (
                      <div className="px-5 pb-3">
                        <div
                          role="alert"
                          className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
                        >
                          {errorMessage}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-[#E4E0D8] bg-[#FAF9F6] px-5 py-3 dark:border-[#262A27] dark:bg-[#151816]">
                      <span className="text-xs text-[#7A766E] dark:text-[#8C8980]">
                        Sent directly to Admin inbox
                      </span>
                      <button
                        type="submit"
                        disabled={isSending}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1B4332] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{isSending ? 'Sending…' : 'Send'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          ) : selectedComplaint ? (
            /* WhatsApp Web–style Chat Thread View */
            <div
              data-testid="contact-complaint-thread"
              className="flex min-h-0 flex-1 flex-col"
            >
              {/* Thread Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E4E0D8] bg-white px-4 py-3 sm:px-6 dark:border-[#262A27] dark:bg-[#171A18]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleMobileBack}
                    aria-label="Back to complaints"
                    className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#3D3B36] hover:bg-[#F2F0EA] md:hidden dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>

                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                      {selectedComplaint.subject}
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64615A] dark:text-[#9C9990]">
                      <span className="tabular-nums">
                        {formatMessageDate(selectedComplaint.createdAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold">
                        {normalizeContactMessageStatus(selectedComplaint.status)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Chat Bubbles Canvas */}
              <div className="campus-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                <div className="mx-auto max-w-3xl space-y-4">
                  {sentNotice && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
                    >
                      <Check className="h-4 w-4 shrink-0" />
                      <span>Message sent</span>
                    </div>
                  )}

                  {/* Student Message Bubble (Right-aligned) */}
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1B4332] px-4 py-3 text-white shadow-xs sm:max-w-[75%] dark:bg-[#234E3A] dark:text-[#F2F0EB]">
                      <div className="mb-1 text-[11px] font-semibold text-white/80 dark:text-[#B7E4C7]">
                        You
                      </div>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                        {selectedComplaint.message}
                      </p>
                      <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[11px] tabular-nums text-white/75 dark:text-[#A3D9B8]">
                        <span>{formatBubbleTime(selectedComplaint.createdAt)}</span>
                        {selectedComplaint.seenByAdmin ? (
                          <CheckCheck
                            data-testid="bubble-tick-seen"
                            className="h-3.5 w-3.5 text-[#93C5FD]"
                            aria-label="Seen by admin"
                          />
                        ) : (
                          <Check
                            data-testid="bubble-tick-sent"
                            className="h-3.5 w-3.5 text-white/75"
                            aria-label="Sent"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Admin Reply Bubble (Left-aligned) */}
                  {selectedComplaint.replyMessage ? (
                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-[#E4E0D8] bg-white px-4 py-3 text-[#1A1916] shadow-xs sm:max-w-[75%] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#F2F0EB]">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[#1B4332] dark:text-[#74C69D]">
                          <span>Admin</span>
                          {selectedComplaint.replySubject && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-normal text-[#64615A] dark:text-[#9C9990]">
                                {selectedComplaint.replySubject}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {selectedComplaint.replyMessage}
                        </p>
                        {selectedComplaint.repliedAt && (
                          <div className="mt-1.5 text-right text-[11px] tabular-nums text-[#7A766E] dark:text-[#8C8980]">
                            {formatBubbleTime(selectedComplaint.repliedAt)}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-2 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
                      Waiting for Admin reply…
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Empty Desktop Right State */
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8E4DC] text-[#1B4332] dark:bg-[#202422] dark:text-[#74C69D]">
                <Mail className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                Select a complaint to open
              </h2>
              <p className="mt-1 max-w-sm text-xs text-[#64615A] dark:text-[#9C9990]">
                Choose a complaint on the left to view your conversation with Admin, or click{' '}
                <span className="font-semibold text-[#1B4332] dark:text-[#74C69D]">
                  New Complaint
                </span>{' '}
                to start one.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
