import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Inbox,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  MessagesSquare,
  Moon,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Square,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ContactMessage,
  UploadedFileSummary,
} from '../utils/chat';
import { CampusLogo } from './CampusLogo';
import { FormattedMessage } from './FormattedMessage';
import { AdminChatManagement } from './admin/AdminChatManagement';
import { AdminCollegeKnowledge } from './admin/AdminCollegeKnowledge';
import { AdminMessagesPanel } from './admin/AdminMessagesPanel';
import { AdminPromptEditor } from './admin/AdminPromptEditor';
import { AdminSecurityPanel } from './admin/AdminSecurityPanel';
import { AdminUserManagement } from './admin/AdminUserManagement';

type AdminSection =
  | 'chat'
  | 'knowledge'
  | 'users'
  | 'chats'
  | 'security'
  | 'prompt'
  | 'messages';

interface AdminPanelProps {
  token: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

export function AdminPanel({
  token,
  isDark,
  onToggleTheme,
  onSignOut,
}: AdminPanelProps) {
  const [activeSection, setActiveSection] = useState<AdminSection>('chat');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [files, setFiles] = useState<UploadedFileSummary[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);

  // Admin verification chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Admin Messages / Complaints state
  const [inboxMessages, setInboxMessages] = useState<ContactMessage[]>([]);
  const [isLoadingInbox, setIsLoadingInbox] = useState(true);
  const [inboxError, setInboxError] = useState<string | null>(null);

  // Database Connection State (real Mongoose status)
  const [isDbConnected, setIsDbConnected] = useState<boolean | null>(null);

  // Live Database Verification Test State
  const [dbTestState, setDbTestState] = useState<{
    tested: boolean;
    loading: boolean;
    success?: boolean;
    databaseName?: string;
    testedAt?: string;
    reason?: string;
  }>({
    tested: false,
    loading: false,
  });
  const [showDbTestModal, setShowDbTestModal] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const handleTestDatabaseConnection = async () => {
    setDbTestState((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch('/api/admin/test-db', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const data = await res.json();
      setDbTestState({
        tested: true,
        loading: false,
        success: Boolean(data.success),
        databaseName: data.databaseName,
        testedAt: data.testedAt || new Date().toLocaleTimeString(),
        reason: data.reason,
      });
      setIsDbConnected(Boolean(data.success));
    } catch (err) {
      setDbTestState({
        tested: true,
        loading: false,
        success: false,
        testedAt: new Date().toLocaleTimeString(),
        reason: err instanceof Error ? err.message : 'Network failure while testing database connection.',
      });
      setIsDbConnected(false);
    }
  };

  const fetchDbStatus = async () => {
    try {
      const res = await fetch('/api/admin/db-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setIsDbConnected(Boolean(data.connected));
      }
    } catch {
      // Ignore network errors
    }
  };

  const fetchFiles = async () => {
    setIsLoadingFiles(true);
    try {
      const res = await fetch('/api/admin/files', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const data = await res.json();
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      // Errors surfaced when opening College Knowledge
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const fetchInbox = async (markSeen = false) => {
    setIsLoadingInbox(true);
    setInboxError(null);
    try {
      if (markSeen) {
        await fetch('/api/admin/messages/mark-seen', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
      }

      const res = await fetch('/api/admin/messages', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load messages.');
      }
      setInboxMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (err) {
      setInboxError(
        err instanceof Error ? err.message : 'Could not load messages.'
      );
    } finally {
      setIsLoadingInbox(false);
    }
  };

  useEffect(() => {
    fetchFiles();
    fetchInbox(false);
    fetchDbStatus();
  }, [token]);

  useEffect(() => {
    if (activeSection === 'messages') {
      fetchInbox(true);
    } else if (activeSection === 'knowledge') {
      fetchFiles();
    }
  }, [activeSection]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [inputValue]);

  useEffect(() => {
    if (activeSection === 'chat') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isChatLoading, activeSection]);

  const stopGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsChatLoading(false);
  };

  const sendAdminQuestion = async (promptText: string, historyForCall: ChatMessage[]) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsChatLoading(true);
    setChatError(null);

    try {
      const res = await fetch('/api/admin/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: promptText,
          history: historyForCall.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
        signal: controller.signal,
      });

      if (res.status === 401) {
        onSignOut();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to verify data right now.');
      }

      const assistantMsg: ChatMessage = {
        id: `admin-msg-${Date.now()}`,
        role: 'assistant',
        content:
          typeof data.reply === 'string'
            ? data.reply
            : 'Sorry, this data is not available. It has not been uploaded.',
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return;
      }
      setChatError(
        err instanceof Error ? err.message : 'Unable to reach CampusGenie right now.'
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsChatLoading(false);
      }
    }
  };

  const handleSendMessage = async () => {
    const promptText = inputValue.trim();
    if (!promptText || isChatLoading) return;
    setInputValue('');

    const userMsg: ChatMessage = {
      id: `admin-user-${Date.now()}`,
      role: 'user',
      content: promptText,
      createdAt: Date.now(),
    };
    const prior = [...messages];
    setMessages([...prior, userMsg]);
    await sendAdminQuestion(promptText, prior);
  };

  const handleRetryLast = async () => {
    if (isChatLoading) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const idx = messages.findIndex((m) => m.id === lastUser.id);
    const prior = idx > 0 ? messages.slice(0, idx) : [];
    await sendAdminQuestion(lastUser.content, prior);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isChatLoading && inputValue.trim()) {
        handleSendMessage();
      }
    }
  };

  const canSend = inputValue.trim().length > 0 && !isChatLoading;
  const newMessageCount = inboxMessages.filter(
    (m) => m.status === 'new' || m.status === 'pending'
  ).length;

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: typeof MessageSquare;
    count?: number;
  }> = [
    { id: 'chat', label: 'Test Chat', icon: MessageSquare },
    { id: 'knowledge', label: 'College Knowledge', icon: BookOpen },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'chats', label: 'Chat Management', icon: MessagesSquare },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'prompt', label: 'AI System Prompt', icon: SlidersHorizontal },
    {
      id: 'messages',
      label: 'Messages',
      icon: Inbox,
      count: newMessageCount > 0 ? newMessageCount : undefined,
    },
  ];

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex h-full w-full flex-col bg-[#F2F0EA] text-[#1A1916] dark:bg-[#171A18] dark:text-[#F2F0EB]">
      {isMobile && (
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E4E0D8] px-4 dark:border-[#262A27]">
          <div className="flex items-center gap-2">
            <CampusLogo size="sm" />
            <span
              className="text-base font-semibold"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Admin Menu
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Close admin sidebar"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#64615A] hover:bg-[#E7E4DC] dark:text-[#9C9990] dark:hover:bg-[#232724]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="campus-scroll flex-1 overflow-y-auto p-3.5">
        <nav aria-label="Admin sections" className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-[#7A766E] dark:text-[#8C8980]">
            Admin Sections
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  if (isMobile) setIsMobileSidebarOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
                  active
                    ? 'bg-white text-[#1A1916] shadow-xs dark:bg-[#232724] dark:text-[#F7F5F0]'
                    : 'text-[#3D3B36] hover:bg-[#E7E4DC] dark:text-[#D0CEC6] dark:hover:bg-[#212523]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? 'text-[#1B4332] dark:text-[#74C69D]'
                        : 'text-[#64615A] dark:text-[#8C8980]'
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#1B4332] dark:text-[#74C69D]">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Database Connection Status & Test Action */}
      <div className="shrink-0 border-t border-[#E4E0D8] p-3 dark:border-[#262A27]">
        <div className="flex items-center gap-2 rounded-lg bg-white/70 px-2.5 py-2 text-xs font-medium shadow-2xs dark:bg-[#232724]/70">
          <Database
            className={`h-3.5 w-3.5 shrink-0 ${
              isDbConnected ? 'text-[#1B4332] dark:text-[#52B788]' : 'text-[#8C8980]'
            }`}
          />
          <span className="truncate text-[#1A1916] dark:text-[#F2F0EB]">
            {isDbConnected ? 'Database connected' : 'Database: local storage'}
          </span>
          {isDbConnected && (
            <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-[#1B4332] dark:bg-[#52B788]" />
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setShowDbTestModal(true);
            handleTestDatabaseConnection();
          }}
          disabled={dbTestState.loading}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#DDD8CE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A1916] shadow-2xs transition-colors hover:bg-[#FAF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB] dark:hover:bg-[#272C29]"
        >
          {dbTestState.loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1B4332] dark:text-[#74C69D]" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-[#1B4332] dark:text-[#74C69D]" />
          )}
          <span>{dbTestState.loading ? 'Testing…' : 'Test Database Connection'}</span>
        </button>

        {/* Live Sidebar Result Banner */}
        {dbTestState.tested && !dbTestState.loading && (
          <div className="mt-2">
            {dbTestState.success ? (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 p-2 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>MongoDB connection successful</span>
                </div>
                <div className="mt-1 space-y-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <div>Database: <span className="font-mono font-medium">{dbTestState.databaseName}</span></div>
                  <div>Time: {dbTestState.testedAt}</div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-500/40 bg-rose-50 p-2 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                <div className="flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>Not connected</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-rose-700 dark:text-rose-400 line-clamp-3">
                  {dbTestState.reason}
                </p>
                <div className="mt-1 text-[10px] text-rose-600/80 dark:text-rose-400/80">
                  Checked: {dbTestState.testedAt}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#FAF9F6] text-[#1A1916] dark:bg-[#121413] dark:text-[#F2F0EB]">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E4E0D8] bg-[#F2F0EA] px-4 sm:px-5 dark:border-[#262A27] dark:bg-[#171A18]">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            aria-label="Open admin navigation"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#3D3B36] transition-colors hover:bg-[#E7E4DC] md:hidden dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
          >
            <Menu className="h-5 w-5" />
          </button>

          <CampusLogo size="sm" />
          <span
            className="truncate text-[15px] font-semibold tracking-tight sm:text-[17px]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CampusGenie Admin
          </span>

          <button
            type="button"
            onClick={() => {
              setShowDbTestModal(true);
              handleTestDatabaseConnection();
            }}
            title="Click to test live MongoDB Atlas connection"
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
              isDbConnected
                ? 'border-[#1B4332]/20 bg-[#1B4332]/10 text-[#1B4332] hover:bg-[#1B4332]/15 dark:border-[#52B788]/30 dark:bg-[#52B788]/20 dark:text-[#74C69D] dark:hover:bg-[#52B788]/30'
                : 'border-[#DDD8CE] bg-white text-[#64615A] hover:bg-[#FAF9F6] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#9C9990] dark:hover:bg-[#272C29]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isDbConnected ? 'bg-[#1B4332] dark:bg-[#52B788]' : 'bg-amber-500'
              }`}
            />
            <span>{isDbConnected ? 'Database connected' : 'Test Database'}</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {activeSection === 'chat' && messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopGeneration();
                setMessages([]);
                setChatError(null);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#E7E4DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear chat</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#E7E4DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
          >
            {isDark ? (
              <>
                <Sun className="h-4 w-4 text-[#D97706]" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-[#1B4332]" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DDD8CE] bg-white px-2.5 sm:px-3 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#FAF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB] dark:hover:bg-[#272C29]"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Admin Sidebar */}
        <aside
          aria-label="Admin sidebar"
          className="hidden md:flex md:w-[260px] lg:w-[272px] shrink-0 flex-col border-r border-[#E4E0D8] dark:border-[#262A27]"
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Admin Drawer */}
        {isMobileSidebarOpen && (
          <div
            className="fixed inset-0 z-40 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
          >
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setIsMobileSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-50 h-full w-[272px] max-w-[85vw] shadow-xl">
              {renderSidebarContent(true)}
            </aside>
          </div>
        )}

        {/* Right Main Pane */}
        <main className="flex min-w-0 flex-1 flex-col h-full">
          {activeSection === 'knowledge' ? (
            <AdminCollegeKnowledge
              token={token}
              files={files}
              isLoading={isLoadingFiles}
              onFilesChange={(updater) => setFiles((prev) => updater(prev))}
              onRefresh={fetchFiles}
              onSessionExpired={onSignOut}
            />
          ) : activeSection === 'users' ? (
            <AdminUserManagement token={token} onSessionExpired={onSignOut} />
          ) : activeSection === 'chats' ? (
            <AdminChatManagement token={token} onSessionExpired={onSignOut} />
          ) : activeSection === 'security' ? (
            <AdminSecurityPanel token={token} onSessionExpired={onSignOut} />
          ) : activeSection === 'prompt' ? (
            <AdminPromptEditor token={token} onSessionExpired={onSignOut} />
          ) : activeSection === 'messages' ? (
            <AdminMessagesPanel
              token={token}
              messages={inboxMessages}
              isLoading={isLoadingInbox}
              error={inboxError}
              onRefresh={() => fetchInbox(true)}
              onMessageUpdated={(updated) =>
                setInboxMessages((prev) =>
                  prev.map((m) => (m.id === updated.id ? updated : m))
                )
              }
              onSessionExpired={onSignOut}
            />
          ) : (
            <>
              {/* Admin Test Chat */}
              {messages.length === 0 && !isChatLoading ? (
                <div className="campus-scroll flex-1 overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
                  <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center text-center">
                    <div className="mb-4 flex justify-center">
                      <CampusLogo size="lg" />
                    </div>
                    <h1
                      className="mx-auto max-w-xl text-2xl font-semibold tracking-tight text-[#1A1916] sm:text-[30px] sm:leading-[1.2] dark:text-[#F5F3EE]"
                      style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
                    >
                      Verify uploaded college data
                    </h1>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#64615A] sm:text-[15px] dark:text-[#A3A098]">
                      Ask a question below to check whether your uploaded <code className="font-mono text-xs">.txt</code> files return the expected answers.
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className="campus-scroll flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-7"
                  data-testid="admin-chat-message-list"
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
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {isChatLoading && (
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

                    {chatError && (
                      <div
                        role="alert"
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
                      >
                        <span>{chatError}</span>
                        <button
                          type="button"
                          onClick={handleRetryLast}
                          className="shrink-0 rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7F1D1D] dark:bg-[#DC2626] dark:hover:bg-[#B91C1C]"
                        >
                          Retry
                        </button>
                      </div>
                    )}

                    <div ref={bottomRef} className="h-1" />
                  </div>
                </div>
              )}

              {/* Bottom Message Box & Send Button */}
              <div className="shrink-0 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6] to-[#FAF9F6]/80 px-3 pb-3 pt-2 sm:px-6 sm:pb-5 dark:from-[#121413] dark:via-[#121413] dark:to-[#121413]/80">
                <div className="mx-auto max-w-3xl">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (canSend) handleSendMessage();
                    }}
                    className="relative flex items-end gap-2 rounded-2xl border border-[#DFDBD2] bg-white p-2 pl-4 shadow-[0_2px_10px_rgba(26,25,22,0.04)] transition-colors focus-within:border-[#1B4332] dark:border-[#2C312E] dark:bg-[#191C1A] dark:shadow-none dark:focus-within:border-[#52B788]"
                  >
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Test a question against uploaded files…"
                      aria-label="Message CampusGenie Admin"
                      className="campus-scroll min-h-[40px] max-h-40 w-full resize-none bg-transparent py-2 text-[15px] leading-relaxed text-[#1A1916] placeholder:text-[#7A766E] focus:outline-none dark:text-[#F2F0EB] dark:placeholder:text-[#8C8980]"
                    />

                    <div className="shrink-0 pb-0.5">
                      {isChatLoading ? (
                        <button
                          type="button"
                          onClick={stopGeneration}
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

                  <p className="mt-2 hidden text-center text-[11px] text-[#7A766E] sm:block dark:text-[#8C8980]">
                    Admin verification chat · Answers strictly from uploaded files
                  </p>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Test Database Connection Modal */}
      {showDbTestModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="db-test-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="relative w-full max-w-lg rounded-2xl border border-[#DDD8CE] bg-[#FAF9F6] p-6 shadow-2xl dark:border-[#2C312E] dark:bg-[#1A1D1B]">
            <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-3 dark:border-[#262A27]">
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-[#1B4332] dark:text-[#74C69D]" />
                <h3 id="db-test-title" className="text-base font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                  Test Database Connection
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDbTestModal(false)}
                aria-label="Close database test modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64615A] hover:bg-[#E7E4DC] dark:text-[#9C9990] dark:hover:bg-[#232724]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              <p className="text-xs text-[#524E48] dark:text-[#A8A49C]">
                Performs a live verification test: pings the MongoDB Atlas cluster, writes a temporary test record, reads it back, and deletes it.
              </p>

              {dbTestState.loading && (
                <div className="flex flex-col items-center justify-center rounded-xl border border-[#DDD8CE] bg-white p-6 dark:border-[#2C312E] dark:bg-[#202422]">
                  <Loader2 className="h-8 w-8 animate-spin text-[#1B4332] dark:text-[#74C69D]" />
                  <p className="mt-3 text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                    Testing MongoDB Atlas connection…
                  </p>
                  <p className="mt-1 text-xs text-[#64615A] dark:text-[#9C9990]">
                    Pinging database server, writing test document, reading back, and cleaning up
                  </p>
                </div>
              )}

              {dbTestState.tested && !dbTestState.loading && (
                <>
                  {dbTestState.success ? (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100">
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
                            MongoDB connection successful
                          </h4>
                          <div className="mt-2 space-y-1 text-xs">
                            <p>
                              <span className="font-semibold text-emerald-800/80 dark:text-emerald-400/80">Database:</span>{' '}
                              <span className="font-mono font-medium text-emerald-950 dark:text-emerald-200">
                                {dbTestState.databaseName}
                              </span>
                            </p>
                            <p>
                              <span className="font-semibold text-emerald-800/80 dark:text-emerald-400/80">Time:</span>{' '}
                              <span className="font-medium text-emerald-950 dark:text-emerald-200">
                                {dbTestState.testedAt}
                              </span>
                            </p>
                          </div>

                          <div className="mt-3 space-y-1.5 rounded-lg bg-emerald-100/60 p-2.5 text-[11px] text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-300">
                            <div className="flex items-center gap-1.5 font-medium">
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>1. Database ping acknowledged</span>
                            </div>
                            <div className="flex items-center gap-1.5 font-medium">
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>2. Temporary test record written</span>
                            </div>
                            <div className="flex items-center gap-1.5 font-medium">
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>3. Verification record read back & deleted</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-50 p-4 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-rose-900 dark:text-rose-300">
                            Not connected
                          </h4>
                          <p className="mt-1.5 text-xs leading-relaxed text-rose-800 dark:text-rose-300">
                            <span className="font-semibold">Reason:</span> {dbTestState.reason}
                          </p>
                          {dbTestState.testedAt && (
                            <p className="mt-2 text-[11px] text-rose-700/80 dark:text-rose-400/80">
                              Checked: {dbTestState.testedAt}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E4E0D8] pt-3 dark:border-[#262A27]">
              <button
                type="button"
                onClick={() => setShowDbTestModal(false)}
                className="rounded-lg border border-[#DDD8CE] px-3.5 py-1.5 text-xs font-medium text-[#1A1916] hover:bg-[#E7E4DC] dark:border-[#2C312E] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleTestDatabaseConnection}
                disabled={dbTestState.loading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50 dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
              >
                {dbTestState.loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>{dbTestState.loading ? 'Testing…' : 'Test Database Connection'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
