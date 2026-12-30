import { useState } from 'react';
import {
  Check,
  LogOut,
  Mail,
  Moon,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import {
  filterConversations,
  groupConversationsByDate,
  type Conversation,
  type StudentProfile,
} from '../utils/chat';
import { CampusLogo } from './CampusLogo';

interface SidebarProps {
  student: StudentProfile;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: 'chat' | 'profile' | 'contact';
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, newTitle: string) => Promise<void>;
  onDeleteConversation: (id: string) => void;
  onOpenProfile: () => void;
  onOpenContactAdmin: () => void;
  unreadReplyCount?: number;
  onSignOut: () => void;
  isOpenDesktop: boolean;
  isOpenMobile: boolean;
  onCloseDesktop: () => void;
  onCloseMobile: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Sidebar({
  student,
  conversations,
  activeConversationId,
  activeView,
  searchQuery,
  onSearchChange,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
  onOpenProfile,
  onOpenContactAdmin,
  unreadReplyCount = 0,
  onSignOut,
  isOpenDesktop,
  isOpenMobile,
  onCloseDesktop,
  onCloseMobile,
  isDark,
  onToggleTheme,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filtered = filterConversations(conversations, searchQuery);
  const groups = groupConversationsByDate(filtered);

  const startEditing = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const commitRename = async (id: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      cancelEditing();
      return;
    }
    await onRenameConversation(id, trimmed);
    setEditingId(null);
    setEditingTitle('');
  };

  const sidebarBody = (isMobile: boolean) => (
    <div className="flex h-full w-[272px] flex-col bg-[#F2F0EA] text-[#1A1916] border-r border-[#E4E0D8] dark:bg-[#171A18] dark:text-[#F2F0EB] dark:border-[#262A27]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onCloseMobile();
          }}
          className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788]"
        >
          <CampusLogo size="sm" />
          <span
            className="text-[17px] font-semibold tracking-tight whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CampusGenie
          </span>
        </button>

        <button
          type="button"
          onClick={isMobile ? onCloseMobile : onCloseDesktop}
          aria-label={isMobile ? 'Close sidebar menu' : 'Collapse sidebar'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#64615A] transition-colors hover:bg-[#E7E4DC] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
        >
          {isMobile ? <X className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Primary New Chat Action */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onCloseMobile();
          }}
          className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-sm font-medium text-[#1A1916] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:bg-[#FAF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB] dark:hover:bg-[#272C29]"
        >
          <Plus className="h-4 w-4 text-[#1B4332] dark:text-[#52B788]" />
          <span className="whitespace-nowrap">New Chat</span>
        </button>
      </div>

      {/* Search History */}
      <div className="px-3 pb-2">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#7A766E] dark:text-[#8C8980]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chats..."
            aria-label="Search conversations"
            className="h-9 w-full rounded-lg border border-transparent bg-[#E9E6DE] pl-8 pr-8 text-[13px] text-[#1A1916] placeholder:text-[#7A766E] focus:border-[#1B4332]/40 focus:bg-white focus:outline-none dark:bg-[#202422] dark:text-[#F2F0EB] dark:placeholder:text-[#8C8980] dark:focus:border-[#52B788]/50 dark:focus:bg-[#252A27]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#7A766E] hover:text-[#1A1916] dark:text-[#8C8980] dark:hover:text-[#F2F0EB]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Conversation History List */}
      <nav
        aria-label="Conversation history"
        className="campus-scroll flex-1 overflow-y-auto px-2 py-2 space-y-5"
      >
        {groups.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[#7A766E] dark:text-[#8C8980]">
            {searchQuery.trim()
              ? 'No matching chats found.'
              : 'No saved chats yet. Start a conversation below.'}
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-[#7A766E] dark:text-[#8C8980]">
                {group.label}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive =
                    activeView === 'chat' && conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;

                  if (isEditing) {
                    return (
                      <li key={conv.id} className="flex items-center gap-1 px-1 py-1">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRename(conv.id);
                            } else if (e.key === 'Escape') {
                              cancelEditing();
                            }
                          }}
                          autoFocus
                          aria-label="Rename chat title"
                          className="h-9 min-w-0 flex-1 rounded-lg border border-[#1B4332] bg-white px-2.5 text-[13px] text-[#1A1916] focus:outline-none dark:border-[#52B788] dark:bg-[#232724] dark:text-[#F2F0EB]"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(conv.id)}
                          aria-label="Save chat title"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#1B4332] text-white dark:bg-[#52B788] dark:text-[#0E1712]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditing}
                          aria-label="Cancel rename"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#64615A] hover:bg-[#E5E1D8] dark:text-[#9C9990] dark:hover:bg-[#272C29]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  }

                  return (
                    <li key={conv.id} className="group relative flex items-center">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          if (isMobile) onCloseMobile();
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex min-h-[40px] w-full items-center rounded-lg px-2.5 py-2 pr-16 text-left text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
                          isActive
                            ? 'bg-[#E5E1D8] font-medium text-[#1A1916] dark:bg-[#272C29] dark:text-[#F7F5F0]'
                            : 'text-[#3D3B36] hover:bg-[#E9E6DE]/80 dark:text-[#D0CEC6] dark:hover:bg-[#212523]'
                        }`}
                      >
                        <span className="truncate">{conv.title}</span>
                      </button>

                      <div
                        className={`absolute right-1 flex items-center gap-0.5 transition-opacity ${
                          isActive
                            ? 'opacity-80 group-hover:opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditing(conv);
                          }}
                          aria-label={`Rename conversation "${conv.title}"`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#7A766E] hover:bg-[#DCD7CC] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#8C8980] dark:hover:bg-[#323834] dark:hover:text-[#F2F0EB]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteConversation(conv.id);
                          }}
                          aria-label={`Delete conversation "${conv.title}"`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#7A766E] hover:bg-[#DCD7CC] hover:text-[#B91C1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#8C8980] dark:hover:bg-[#323834] dark:hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </nav>

      {/* Sidebar Footer: Contact Admin, Profile, Theme, Sign Out */}
      <div className="shrink-0 space-y-1 border-t border-[#E4E0D8] px-3 py-3 dark:border-[#262A27]">
        <button
          type="button"
          onClick={() => {
            onOpenContactAdmin();
            if (isMobile) onCloseMobile();
          }}
          aria-current={activeView === 'contact' ? 'page' : undefined}
          className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
            activeView === 'contact'
              ? 'bg-[#E5E1D8] text-[#1A1916] dark:bg-[#272C29] dark:text-[#F7F5F0]'
              : 'text-[#3D3B36] hover:bg-[#E7E4DC] dark:text-[#D0CEC6] dark:hover:bg-[#232724]'
          }`}
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B4332]/12 text-[#1B4332] dark:bg-[#52B788]/20 dark:text-[#74C69D]">
            <Mail className="h-3.5 w-3.5" />
          </div>
          <span className="min-w-0 flex-1 truncate">Contact Admin</span>
          {unreadReplyCount > 0 && (
            <span
              data-testid="contact-admin-unread-badge"
              aria-label={`${unreadReplyCount} unread replies from admin`}
              className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#DC2626] px-1.5 font-mono text-[11px] font-semibold tabular-nums text-white"
            >
              {unreadReplyCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenProfile();
            if (isMobile) onCloseMobile();
          }}
          aria-current={activeView === 'profile' ? 'page' : undefined}
          className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:focus-visible:ring-[#52B788] ${
            activeView === 'profile'
              ? 'bg-[#E5E1D8] text-[#1A1916] dark:bg-[#272C29] dark:text-[#F7F5F0]'
              : 'text-[#3D3B36] hover:bg-[#E7E4DC] dark:text-[#D0CEC6] dark:hover:bg-[#232724]'
          }`}
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B4332]/12 text-[#1B4332] dark:bg-[#52B788]/20 dark:text-[#74C69D]">
            <UserRound className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">
              {student.firstName} {student.lastName}
            </div>
            <div className="truncate text-[11px] text-[#7A766E] dark:text-[#8C8980]">
              Profile · {student.course} · Sem {student.semester}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex min-h-[38px] flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#E7E4DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#D97706]" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#1B4332]" />
                <span>Dark mode</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#64615A] transition-colors hover:bg-[#E7E4DC] hover:text-[#B91C1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F87171]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out overflow-hidden ${
          isOpenDesktop ? 'w-[272px]' : 'w-0'
        }`}
        aria-hidden={!isOpenDesktop}
      >
        {isOpenDesktop && sidebarBody(false)}
      </aside>

      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chat navigation"
        >
          <div
            className="fixed inset-0 bg-black/40 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full shadow-xl">
            {sidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
