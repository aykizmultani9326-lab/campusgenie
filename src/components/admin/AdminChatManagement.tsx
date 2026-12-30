import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  MessageSquare,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { Conversation, StudentProfile } from '../../utils/chat';

interface AdminChatManagementProps {
  token: string;
  onSessionExpired: () => void;
}

function formatChatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatMessageTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminChatManagement({
  token,
  onSessionExpired,
}: AdminChatManagementProps) {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(true);
  const [studentFilter, setStudentFilter] = useState('');

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStudents = async () => {
    setIsLoadingStudents(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load students.');
      }
      const list = Array.isArray(data.users) ? (data.users as StudentProfile[]) : [];
      setStudents(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load students.');
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const loadStudentChats = async (studentId: string) => {
    setIsLoadingChats(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(studentId)}/conversations`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load chat history.');
      }
      const list = Array.isArray(data.conversations)
        ? ([...data.conversations] as Conversation[]).sort(
            (a, b) => b.updatedAt - a.updatedAt
          )
        : [];
      setConversations(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load chat history.');
    } finally {
      setIsLoadingChats(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, [token]);

  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setSelectedConversationId(null);
    loadStudentChats(studentId);
  };

  const filteredStudents = useMemo(() => {
    const q = studentFilter.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => {
      const full = `${s.firstName} ${s.lastName}`.toLowerCase();
      return (
        full.includes(q) || s.registerNumber.toLowerCase().includes(q)
      );
    });
  }, [students, studentFilter]);

  const selectedStudent =
    students.find((s) => s.id === selectedStudentId) ?? null;

  const selectedConversation =
    conversations.find((c) => c.id === selectedConversationId) ?? null;

  const showMobileRightPane = Boolean(selectedConversation);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Header (hidden on mobile when inspecting full-page right chat) */}
      <div
        className={`shrink-0 items-center justify-between gap-3 border-b border-[#E4E0D8] bg-[#FAF9F6] px-4 py-3.5 sm:px-6 dark:border-[#262A27] dark:bg-[#121413] ${
          showMobileRightPane ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div>
          <h1
            className="text-xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Chat Management
          </h1>
          <p className="text-xs text-[#64615A] dark:text-[#9C9990]">
            Select a student on the left, then tap a topic to read the chat on the right.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            selectedStudentId ? loadStudentChats(selectedStudentId) : loadStudents()
          }
          disabled={isLoadingStudents || isLoadingChats}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${
              isLoadingStudents || isLoadingChats ? 'animate-spin' : ''
            }`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="shrink-0 px-4 pt-3 sm:px-6">
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        </div>
      )}

      {/* Split Screen Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Pane: Student Names -> Student's Chat Topics + Dates */}
        <section
          aria-label="Students and chat topics"
          className={`min-h-0 w-full flex-col border-r border-[#E4E0D8] bg-white md:w-[320px] lg:w-[350px] md:shrink-0 dark:border-[#262A27] dark:bg-[#171A18] ${
            showMobileRightPane ? 'hidden md:flex' : 'flex'
          }`}
        >
          {!selectedStudent ? (
            <div
              data-testid="chat-mgmt-student-list"
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="shrink-0 border-b border-[#E4E0D8] p-3.5 space-y-2.5 dark:border-[#262A27]">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#64615A] dark:text-[#9C9990]">
                  Students ({filteredStudents.length})
                </div>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A766E] dark:text-[#8C8980]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={studentFilter}
                    onChange={(e) => setStudentFilter(e.target.value)}
                    placeholder="Search student name or register no..."
                    aria-label="Filter students for chat inspection"
                    className="h-9 w-full rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] pl-8 pr-3 text-xs text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788]"
                  />
                </div>
              </div>

              <div className="campus-scroll flex-1 overflow-y-auto">
                {isLoadingStudents ? (
                  <div className="py-10 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
                    Loading students…
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
                    No students found
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E4E0D8] dark:divide-[#262A27]">
                    {filteredStudents.map((stu) => (
                      <li key={stu.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectStudent(stu.id)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#1F2320]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                              {stu.firstName} {stu.lastName}
                            </div>
                            <div className="mt-0.5 font-mono text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                              {stu.registerNumber}
                            </div>
                          </div>
                          <ChevronRight
                            className="h-4 w-4 shrink-0 text-[#7A766E] dark:text-[#8C8980]"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div
              data-testid="chat-mgmt-chat-list"
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="shrink-0 border-b border-[#E4E0D8] bg-[#F2F0EA]/60 px-3.5 py-3 dark:border-[#262A27] dark:bg-[#1D211E]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentId(null);
                    setSelectedConversationId(null);
                    setConversations([]);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#E7E4DC] hover:text-[#1A1916] dark:text-[#9C9990] dark:hover:bg-[#272C29] dark:hover:text-[#F2F0EB]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All students</span>
                </button>
                <div className="mt-1.5 px-2">
                  <div className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                    {selectedStudent.firstName} {selectedStudent.lastName}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-[#64615A] dark:text-[#9C9990]">
                    {selectedStudent.registerNumber} · {conversations.length} chat
                    {conversations.length === 1 ? '' : 's'}
                  </div>
                </div>
              </div>

              <div className="campus-scroll flex-1 overflow-y-auto">
                {isLoadingChats ? (
                  <div className="py-10 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
                    Loading chat topics…
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <MessageSquare className="mx-auto mb-2 h-6 w-6 text-[#7A766E] dark:text-[#8C8980]" />
                    <p className="text-xs font-medium text-[#1A1916] dark:text-[#F2F0EB]">
                      No chats found
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E4E0D8] dark:divide-[#262A27]">
                    {conversations.map((conv) => {
                      const isActive = conv.id === selectedConversationId;
                      return (
                        <li key={conv.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedConversationId(conv.id)}
                            aria-current={isActive ? 'true' : undefined}
                            className={`flex w-full items-center justify-between gap-2.5 px-4 py-3.5 text-left transition-colors ${
                              isActive
                                ? 'bg-[#E5E1D8]/70 dark:bg-[#232825]'
                                : 'hover:bg-[#FAF9F6] dark:hover:bg-[#1F2320]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                                  {conv.title}
                                </span>
                                {conv.deletedByStudent && (
                                  <span className="text-[11px] font-semibold text-[#DC2626] dark:text-[#F87171]">
                                    Deleted
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                                {formatChatDate(conv.updatedAt)}
                              </div>
                            </div>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-[#7A766E] dark:text-[#8C8980]"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right Pane: Full Chat Screen (full-page with Back button on mobile) */}
        <section
          aria-label="Conversation messages"
          className={`min-h-0 flex-1 flex-col bg-[#F5F2EB]/60 dark:bg-[#121413] ${
            showMobileRightPane ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!selectedConversation || !selectedStudent ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8E4DC] text-[#1B4332] dark:bg-[#202422] dark:text-[#74C69D]">
                <MessageSquare className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                {selectedStudent
                  ? `Select a topic from ${selectedStudent.firstName}'s list`
                  : 'Select a student to inspect chats'}
              </h2>
              <p className="mt-1 max-w-sm text-xs text-[#64615A] dark:text-[#9C9990]">
                Full conversation messages appear here on the right when a topic is tapped.
              </p>
            </div>
          ) : (
            <div
              data-testid="chat-mgmt-messages"
              className="flex min-h-0 flex-1 flex-col"
            >
              {/* Conversation Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E4E0D8] bg-white px-4 py-3 sm:px-6 dark:border-[#262A27] dark:bg-[#171A18]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedConversationId(null)}
                    aria-label="Back to chat topics"
                    className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#3D3B36] hover:bg-[#F2F0EA] md:hidden dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                        {selectedConversation.title}
                      </h2>
                      {selectedConversation.deletedByStudent && (
                        <span className="text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                          Deleted
                        </span>
                      )}
                    </div>
                    <div className="text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                      {selectedStudent.firstName} {selectedStudent.lastName} ·{' '}
                      {selectedStudent.registerNumber} ·{' '}
                      {formatChatDate(selectedConversation.updatedAt)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Chat Transcript Area */}
              <div className="campus-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                {selectedConversation.messages.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[#7A766E] dark:text-[#8C8980]">
                    No messages in this conversation.
                  </div>
                ) : (
                  <ul className="mx-auto max-w-3xl space-y-3">
                    {selectedConversation.messages.map((msg) => {
                      const isStudent = msg.role === 'user';
                      return (
                        <li
                          key={msg.id}
                          className={`flex ${isStudent ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-xs sm:max-w-[75%] ${
                              isStudent
                                ? 'rounded-br-sm bg-[#1B4332] text-white dark:bg-[#234E3A] dark:text-[#F2F0EB]'
                                : 'rounded-bl-sm border border-[#E4E0D8] bg-white text-[#1A1916] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#F2F0EB]'
                            }`}
                          >
                            <div
                              className={`mb-1 flex items-center justify-between gap-4 text-[11px] font-semibold ${
                                isStudent
                                  ? 'text-white/80 dark:text-[#B7E4C7]'
                                  : 'text-[#1B4332] dark:text-[#74C69D]'
                              }`}
                            >
                              <span>
                                {isStudent
                                  ? `${selectedStudent.firstName} ${selectedStudent.lastName}`
                                  : 'CampusGenie'}
                              </span>
                              <span
                                className={`font-mono font-normal tabular-nums ${
                                  isStudent
                                    ? 'text-white/70 dark:text-[#A3D9B8]'
                                    : 'text-[#7A766E] dark:text-[#8C8980]'
                                }`}
                              >
                                {formatMessageTime(msg.createdAt)}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                              {msg.content}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
