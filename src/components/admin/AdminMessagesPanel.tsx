import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Inbox, Mail, RefreshCw, Search, Send, X } from 'lucide-react';
import {
  countContactMessagesByStatus,
  filterContactMessages,
  normalizeContactMessageStatus,
  type AdminMessageStatusFilter,
  type ContactMessage,
} from '../../utils/chat';

interface AdminMessagesPanelProps {
  token: string;
  messages: ContactMessage[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onMessageUpdated: (updated: ContactMessage) => void;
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

export function AdminMessagesPanel({
  token,
  messages,
  isLoading,
  error,
  onRefresh,
  onMessageUpdated,
  onSessionExpired,
}: AdminMessagesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<AdminMessageStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [replySentNotice, setReplySentNotice] = useState(false);

  const statusCounts = useMemo(
    () => countContactMessagesByStatus(messages),
    [messages]
  );

  const filteredMessages = useMemo(
    () => filterContactMessages(messages, statusFilter, searchQuery),
    [messages, statusFilter, searchQuery]
  );

  const selectedMessage =
    filteredMessages.find((m) => m.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedMessage) {
      setReplySubject(
        selectedMessage.replySubject || `Re: ${selectedMessage.subject}`
      );
      setReplyBody(selectedMessage.replyMessage || '');
      setActionError(null);
      setReplySentNotice(false);
    }
  }, [selectedId]);

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMessage) return;

    setActionError(null);
    setReplySentNotice(false);
    setIsSending(true);

    try {
      const res = await fetch(
        `/api/admin/messages/${encodeURIComponent(selectedMessage.id)}/reply`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            subject: replySubject.trim(),
            message: replyBody.trim(),
          }),
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not send reply.');
      }
      if (data.message) {
        onMessageUpdated(data.message);
      }
      setReplySentNotice(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setIsSending(false);
    }
  };

  const handleMarkResolved = async (msgId: string) => {
    setActionError(null);
    setIsResolving(true);
    try {
      const res = await fetch(`/api/admin/messages/${encodeURIComponent(msgId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'resolved' }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not mark message as resolved.');
      }
      if (data.message) {
        onMessageUpdated(data.message);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1
              className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Messages
            </h1>
            <p className="mt-1 text-sm text-[#64615A] dark:text-[#9C9990]">
              Click any student complaint to reply directly or mark it resolved.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {(error || actionError) && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {actionError || error}
          </div>
        )}

        {isLoading && messages.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center text-sm text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]">
            Loading messages…
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center dark:border-[#292D2A] dark:bg-[#191C1A]">
            <Inbox className="mx-auto mb-2.5 h-6 w-6 text-[#7A766E] dark:text-[#8C8980]" />
            <p className="text-sm font-medium text-[#1A1916] dark:text-[#F2F0EB]">
              No student messages yet
            </p>
            <p className="mt-1 text-xs text-[#7A766E] dark:text-[#8C8980]">
              Messages sent through Contact Admin will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Filter Bar: Status Tabs + Search */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter messages by status"
                data-testid="admin-messages-status-filter"
                className="inline-flex flex-wrap gap-1 rounded-xl border border-[#E4E0D8] bg-[#F2F0EA] p-1 dark:border-[#262A27] dark:bg-[#171A18]"
              >
                {(
                  [
                    { key: 'all', label: 'All', count: statusCounts.all },
                    { key: 'New', label: 'New', count: statusCounts.New },
                    { key: 'Replied', label: 'Replied', count: statusCounts.Replied },
                    { key: 'Resolved', label: 'Resolved', count: statusCounts.Resolved },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(tab.key)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
                        active
                          ? 'bg-white text-[#1A1916] shadow-xs dark:bg-[#232724] dark:text-[#F7F5F0]'
                          : 'text-[#64615A] hover:text-[#1A1916] dark:text-[#9C9990] dark:hover:text-[#F2F0EB]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active
                            ? 'text-[#1B4332] dark:text-[#74C69D]'
                            : 'text-[#7A766E] dark:text-[#8C8980]'
                        }`}
                      >
                        ({tab.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A766E] dark:text-[#8C8980]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  data-testid="admin-messages-search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subject, student, reg. no..."
                  aria-label="Search student messages"
                  className="h-10 w-full rounded-xl border border-[#DDD8CE] bg-white pl-9 pr-8 text-xs text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:focus:border-[#52B788]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear message search"
                    className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#7A766E] hover:text-[#1A1916] dark:text-[#8C8980] dark:hover:text-[#F2F0EB]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {filteredMessages.length === 0 ? (
              <div
                data-testid="admin-messages-filtered-empty"
                className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center dark:border-[#292D2A] dark:bg-[#191C1A]"
              >
                <Inbox className="mx-auto mb-2.5 h-6 w-6 text-[#7A766E] dark:text-[#8C8980]" />
                <p className="text-sm font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                  No matching messages
                </p>
                <p className="mt-1 text-xs text-[#7A766E] dark:text-[#8C8980]">
                  No complaints match the current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-4 inline-flex h-9 items-center rounded-xl border border-[#DDD8CE] bg-[#FAF9F6] px-3.5 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB] dark:hover:bg-[#272C29]"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.05fr]">
                {/* Left List: Student Complaints */}
                <ul className="space-y-2.5" data-testid="admin-messages-list">
                  {filteredMessages.map((msg) => {
                    const label = normalizeContactMessageStatus(msg.status);
                const isSelected = msg.id === selectedId;
                const statusColor =
                  label === 'Resolved'
                    ? 'text-[#1B4332] dark:text-[#74C69D]'
                    : label === 'Replied'
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#B45309] dark:text-[#FBBF24]';

                return (
                  <li key={msg.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(msg.id)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                        isSelected
                          ? 'border-[#1B4332] bg-[#FAF9F6] ring-1 ring-[#1B4332]/30 dark:border-[#52B788] dark:bg-[#1F2421] dark:ring-[#52B788]/30'
                          : 'border-[#E4E0D8] bg-white hover:bg-[#FAF9F6] dark:border-[#292D2A] dark:bg-[#191C1A] dark:hover:bg-[#1F2320]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                          {msg.subject}
                        </span>
                        <span className={`text-xs font-semibold ${statusColor}`}>
                          {label}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64615A] dark:text-[#9C9990]">
                        <span className="font-medium text-[#1A1916] dark:text-[#E5E3DD]">
                          {msg.studentName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{msg.registerNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatMessageDate(msg.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#4A4740] dark:text-[#B8B5AD]">
                        {msg.message}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Right Pane: Complaint Detail + Gmail-style Reply Form */}
            <div className="h-fit rounded-2xl border border-[#E4E0D8] bg-white overflow-hidden dark:border-[#292D2A] dark:bg-[#191C1A]">
              {!selectedMessage ? (
                <div className="p-8 text-center">
                  <Mail className="mx-auto mb-2.5 h-6 w-6 text-[#7A766E] dark:text-[#8C8980]" />
                  <p className="text-sm font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                    Select a message to reply
                  </p>
                  <p className="mt-1 text-xs text-[#7A766E] dark:text-[#8C8980]">
                    Click any student complaint on the left to open the reply form.
                  </p>
                </div>
              ) : (
                <div>
                  {/* Original Message Details */}
                  <div className="border-b border-[#E4E0D8] p-5 dark:border-[#262A27]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                          {selectedMessage.subject}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64615A] dark:text-[#9C9990]">
                          <span className="font-medium text-[#1A1916] dark:text-[#E5E3DD]">
                            {selectedMessage.studentName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {selectedMessage.registerNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatMessageDate(selectedMessage.createdAt)}
                          </span>
                        </div>
                      </div>

                      {selectedMessage.status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={isResolving}
                          onClick={() => handleMarkResolved(selectedMessage.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1B4332]/30 bg-[#ECFDF5] px-3 text-xs font-medium text-[#1B4332] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>
                            {isResolving ? 'Updating…' : 'Mark as resolved'}
                          </span>
                        </button>
                      )}
                    </div>

                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#3D3B36] dark:text-[#D0CEC6]">
                      {selectedMessage.message}
                    </p>
                  </div>

                  {/* Gmail-style Reply Form */}
                  <form onSubmit={handleSendReply}>
                    <div className="bg-[#F2F0EA]/70 px-5 py-2.5 text-xs font-semibold text-[#3D3B36] dark:bg-[#202422] dark:text-[#D0CEC6]">
                      Reply to Student
                    </div>

                    <div className="flex items-center gap-3 border-b border-[#E4E0D8] px-5 py-2.5 dark:border-[#262A27]">
                      <label
                        htmlFor="reply-to"
                        className="w-16 shrink-0 text-xs font-medium text-[#7A766E] dark:text-[#8C8980]"
                      >
                        To
                      </label>
                      <input
                        id="reply-to"
                        type="text"
                        readOnly
                        value={`${selectedMessage.studentName} (${selectedMessage.registerNumber})`}
                        className="w-full bg-transparent text-sm font-medium text-[#1A1916] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    <div className="flex items-center gap-3 border-b border-[#E4E0D8] px-5 py-2.5 dark:border-[#262A27]">
                      <label
                        htmlFor="reply-subject"
                        className="w-16 shrink-0 text-xs font-medium text-[#7A766E] dark:text-[#8C8980]"
                      >
                        Subject
                      </label>
                      <input
                        id="reply-subject"
                        type="text"
                        required
                        maxLength={150}
                        value={replySubject}
                        onChange={(e) => {
                          setReplySubject(e.target.value);
                          setReplySentNotice(false);
                        }}
                        className="w-full bg-transparent text-sm text-[#1A1916] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    <div className="px-5 py-3.5">
                      <label htmlFor="reply-message" className="sr-only">
                        Reply message
                      </label>
                      <textarea
                        id="reply-message"
                        rows={5}
                        required
                        maxLength={4000}
                        value={replyBody}
                        onChange={(e) => {
                          setReplyBody(e.target.value);
                          setReplySentNotice(false);
                        }}
                        placeholder="Write your reply to the student..."
                        className="campus-scroll w-full resize-y bg-transparent text-sm leading-relaxed text-[#1A1916] placeholder:text-[#8C8980] focus:outline-none dark:text-[#F2F0EB]"
                      />
                    </div>

                    {replySentNotice && (
                      <div className="px-5 pb-3">
                        <div
                          role="status"
                          className="flex items-center gap-2 rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-3.5 py-2 text-xs font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          <span>Reply sent to student</span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end border-t border-[#E4E0D8] bg-[#FAF9F6] px-5 py-3 dark:border-[#262A27] dark:bg-[#151816]">
                      <button
                        type="submit"
                        disabled={isSending}
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1B4332] px-5 text-xs font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{isSending ? 'Sending…' : 'Send'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
