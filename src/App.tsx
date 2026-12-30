/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Menu, PanelLeftOpen, SquarePen } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { ChatComposer } from './components/ChatComposer';
import { ChatMessageList } from './components/ChatMessageList';
import { ContactAdminPage } from './components/ContactAdminPage';
import { LoginPage } from './components/LoginPage';
import { ProfilePage } from './components/ProfilePage';
import { Sidebar } from './components/Sidebar';
import {
  createConversationTitle,
  type ChatMessage,
  type ContactMessage,
  type Conversation,
  type StudentProfile,
  type UserRole,
} from './utils/chat';

const STORAGE_THEME_KEY = 'campusgenie.theme.v1';

interface AuthSession {
  token: string;
  role: UserRole;
  user?: StudentProfile;
}

function loadInitialTheme(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage errors
  }
  return false;
}

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'chat' | 'profile' | 'contact'>('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSidebarOpenDesktop, setIsSidebarOpenDesktop] = useState(true);
  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [isDark, setIsDark] = useState(loadInitialTheme);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [isLoadingContactMessages, setIsLoadingContactMessages] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const locallyReadReplyIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [isDark]);

  // Load student's own conversations when signed in as a student
  useEffect(() => {
    if (!session || session.role !== 'student') {
      setConversations([]);
      setActiveConversationId(null);
      return;
    }

    let cancelled = false;
    fetch('/api/conversations', {
      headers: { Authorization: `Bearer ${session.token}` },
    })
      .then((res) => {
        if (res.status === 401) {
          handleSignOut();
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.conversations)) {
          setConversations(data.conversations);
        }
      })
      .catch(() => {
        // Ignore initial fetch errors
      });

    return () => {
      cancelled = true;
    };
  }, [session?.token, session?.role]);

  // Poll student's Contact Admin messages every 4 seconds for unread replies & seen ticks
  useEffect(() => {
    if (!session || session.role !== 'student') {
      setContactMessages([]);
      setIsLoadingContactMessages(false);
      locallyReadReplyIdsRef.current.clear();
      return;
    }

    let cancelled = false;
    const token = session.token;

    const loadContactMessages = async (showSpinner: boolean) => {
      if (showSpinner) setIsLoadingContactMessages(true);
      try {
        const res = await fetch('/api/contact-admin', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          if (!cancelled) handleSignOut();
          return;
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (!cancelled && data && Array.isArray(data.messages)) {
          const merged = (data.messages as ContactMessage[]).map((msg) =>
            locallyReadReplyIdsRef.current.has(msg.id)
              ? { ...msg, replyReadByStudent: true }
              : msg
          );
          setContactMessages(merged);
        }
      } catch {
        // Ignore transient polling errors
      } finally {
        if (!cancelled && showSpinner) {
          setIsLoadingContactMessages(false);
        }
      }
    };

    loadContactMessages(true);
    const intervalId = window.setInterval(() => {
      loadContactMessages(false);
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [session?.token, session?.role]);

  const stopGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
  };

  const handleSignOut = () => {
    stopGeneration();
    setSession(null);
    setConversations([]);
    setContactMessages([]);
    locallyReadReplyIdsRef.current.clear();
    setActiveConversationId(null);
    setActiveView('chat');
    setSearchQuery('');
    setInputValue('');
    setErrorMessage(null);
    setIsSidebarOpenMobile(false);
  };

  if (!session) {
    return (
      <LoginPage
        onLoginSuccess={(payload) => {
          setSession(payload);
          setActiveView('chat');
          setActiveConversationId(null);
          setErrorMessage(null);
        }}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />
    );
  }

  if (session.role === 'admin') {
    return (
      <AdminPanel
        token={session.token}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onSignOut={handleSignOut}
      />
    );
  }

  const student = session.user!;
  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  const handleNewChat = () => {
    stopGeneration();
    setActiveView('chat');
    setActiveConversationId(null);
    setErrorMessage(null);
    setInputValue('');
  };

  const handleSelectConversation = (id: string) => {
    stopGeneration();
    setActiveView('chat');
    setActiveConversationId(id);
    setErrorMessage(null);
  };

  const handleRenameConversation = async (id: string, newTitle: string) => {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ title: newTitle }),
      });
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.conversation) {
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? data.conversation : c))
        );
      }
    } catch {
      // Ignore transient rename errors
    }
  };

  const handleDeleteConversation = async (id: string) => {
    if (id === activeConversationId) {
      stopGeneration();
      setActiveConversationId(null);
      setErrorMessage(null);
    }

    setConversations((prev) => prev.filter((c) => c.id !== id));

    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (res.status === 401) {
        handleSignOut();
      }
    } catch {
      // Ignore transient delete errors
    }
  };

  const sendChatRequest = async (params: {
    promptText: string;
    existingConvId: string | null;
    regenerate?: boolean;
  }) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          conversationId: params.existingConvId || undefined,
          message: params.promptText,
          regenerate: Boolean(params.regenerate),
        }),
        signal: controller.signal,
      });

      if (res.status === 401) {
        handleSignOut();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to reach CampusGenie right now.');
      }

      const serverConv = data.conversation as Conversation;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === serverConv.id);
        if (exists) {
          return prev.map((c) => (c.id === serverConv.id ? serverConv : c));
        }
        return [serverConv, ...prev];
      });
      setActiveConversationId(serverConv.id);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Something went wrong while fetching a reply.'
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleSendMessage = async () => {
    const promptText = inputValue.trim();
    if (!promptText || isLoading) return;
    setInputValue('');

    const existingConvId = activeConversationId;
    const now = Date.now();
    const optimisticMsg: ChatMessage = {
      id: `temp-${now}`,
      role: 'user',
      content: promptText,
      createdAt: now,
    };

    if (existingConvId) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === existingConvId
            ? { ...c, updatedAt: now, messages: [...c.messages, optimisticMsg] }
            : c
        )
      );
    } else {
      const tempId = `temp-conv-${now}`;
      const tempConv: Conversation = {
        id: tempId,
        title: createConversationTitle(promptText),
        updatedAt: now,
        messages: [optimisticMsg],
      };
      setConversations((prev) => [tempConv, ...prev]);
      setActiveConversationId(tempId);

      // Remove optimistic temp conv once server returns real conversation ID
      await sendChatRequest({ promptText, existingConvId: null });
      setConversations((prev) => prev.filter((c) => c.id !== tempId));
      return;
    }

    await sendChatRequest({ promptText, existingConvId });
  };

  const handleRegenerate = async () => {
    if (!activeConversation || isLoading) return;
    const msgs = activeConversation.messages;
    const lastUserMsg = [...msgs].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg) return;

    const trimmed =
      msgs[msgs.length - 1]?.role === 'assistant' ? msgs.slice(0, -1) : msgs;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id ? { ...c, messages: trimmed } : c
      )
    );

    await sendChatRequest({
      promptText: lastUserMsg.content,
      existingConvId: activeConversation.id,
      regenerate: true,
    });
  };

  const handleRetryLast = async () => {
    if (!activeConversation || isLoading) return;
    const lastUserMsg = [...activeConversation.messages]
      .reverse()
      .find((m) => m.role === 'user');
    if (!lastUserMsg) return;
    const existingId = activeConversation.id.startsWith('temp-conv-')
      ? null
      : activeConversation.id;
    await sendChatRequest({
      promptText: lastUserMsg.content,
      existingConvId: existingId,
    });
  };

  const handleMarkContactReplyRead = async (messageId: string) => {
    locallyReadReplyIdsRef.current.add(messageId);
    setContactMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, replyReadByStudent: true } : m
      )
    );

    try {
      const res = await fetch(
        `/api/contact-admin/${encodeURIComponent(messageId)}/read`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.token}` },
        }
      );
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.message) {
          setContactMessages((prev) =>
            prev.map((m) => (m.id === messageId ? data.message : m))
          );
        }
      }
    } catch {
      // Keep optimistic read state locally; next poll or click will reconcile
    }
  };

  const unreadReplyCount = contactMessages.filter(
    (m) => Boolean(m.replyMessage) && m.replyReadByStudent === false
  ).length;

  const headerTitle =
    activeView === 'profile'
      ? 'Student Profile'
      : activeView === 'contact'
      ? 'Contact Admin'
      : activeConversation
      ? activeConversation.title
      : 'CampusGenie';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#FAF9F6] text-[#1A1916] dark:bg-[#121413] dark:text-[#F2F0EB]">
      <Sidebar
        student={student}
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenProfile={() => setActiveView('profile')}
        onOpenContactAdmin={() => setActiveView('contact')}
        unreadReplyCount={unreadReplyCount}
        onSignOut={handleSignOut}
        isOpenDesktop={isSidebarOpenDesktop}
        isOpenMobile={isSidebarOpenMobile}
        onCloseDesktop={() => setIsSidebarOpenDesktop(false)}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex min-w-0 flex-1 flex-col h-full">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E8E4DC]/80 px-3 sm:px-5 dark:border-[#222623]">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSidebarOpenMobile(true)}
              aria-label="Open sidebar menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64615A] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] md:hidden dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
            >
              <Menu className="h-5 w-5" />
            </button>

            {!isSidebarOpenDesktop && (
              <button
                type="button"
                onClick={() => setIsSidebarOpenDesktop(true)}
                aria-label="Expand sidebar"
                className="hidden md:inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64615A] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <span
              className="truncate text-[15px] font-medium text-[#1A1916] dark:text-[#F2F0EB]"
              style={
                activeView === 'chat' && !activeConversation
                  ? { fontFamily: 'var(--font-display)' }
                  : undefined
              }
            >
              {headerTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="New Chat"
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#D0CEC6] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB] ${
                activeConversation || activeView !== 'chat' ? 'flex' : 'flex md:hidden'
              }`}
            >
              <SquarePen className="h-4 w-4" />
              <span className="whitespace-nowrap">New Chat</span>
            </button>
          </div>
        </header>

        {activeView === 'profile' ? (
          <ProfilePage
            token={session.token}
            student={student}
            onProfileUpdated={(updatedUser) =>
              setSession((prev) => (prev ? { ...prev, user: updatedUser } : prev))
            }
            onBackToChat={() => setActiveView('chat')}
          />
        ) : activeView === 'contact' ? (
          <ContactAdminPage
            token={session.token}
            messages={contactMessages}
            isLoadingHistory={isLoadingContactMessages}
            onMessageSent={(newMsg) =>
              setContactMessages((prev) => [newMsg, ...prev])
            }
            onMarkReplyRead={handleMarkContactReplyRead}
            onBackToChat={() => setActiveView('chat')}
            onSessionExpired={handleSignOut}
          />
        ) : (
          <>
            <ChatMessageList
              studentName={student.firstName}
              messages={activeConversation?.messages ?? []}
              isLoading={isLoading}
              errorMessage={errorMessage}
              onRetryLast={handleRetryLast}
              onRegenerate={handleRegenerate}
            />

            <ChatComposer
              value={inputValue}
              onChange={setInputValue}
              onSubmit={handleSendMessage}
              onStop={stopGeneration}
              isLoading={isLoading}
            />
          </>
        )}
      </main>
    </div>
  );
}
