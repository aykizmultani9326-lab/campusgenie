export type ChatRole = 'user' | 'assistant';
export type UserRole = 'student' | 'admin';
export type CourseOption = 'BCA' | 'BBA' | 'BTech' | 'BSc';
export type VerificationStatus = 'pending' | 'verified';
export type AccountStatus = 'active' | 'blocked';

export const COURSE_OPTIONS: CourseOption[] = ['BCA', 'BBA', 'BTech', 'BSc'];
export const SEMESTER_OPTIONS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
  deletedByStudent?: boolean;
  deletedAt?: number | null;
}

export interface StudentProfile {
  id: string;
  firstName: string;
  lastName: string;
  registerNumber: string;
  email: string;
  dateOfBirth: string;
  course: CourseOption;
  semester: string;
  role: 'student';
  verificationStatus: VerificationStatus;
  status: AccountStatus;
  lastLoginAt: number | null;
  createdAt?: number;
}

export interface AdminProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: 'admin';
  lastLoginAt: number | null;
  createdAt: number;
}

export interface UploadedFileSummary {
  id: string;
  originalName: string;
  size: number;
  uploadedAt: number;
  lineCount: number;
  course?: CourseOption;
}

export type ContactMessageStatus = 'new' | 'pending' | 'replied' | 'resolved';

export interface ContactMessage {
  id: string;
  studentId: string;
  studentName: string;
  registerNumber: string;
  subject: string;
  message: string;
  createdAt: number;
  status: ContactMessageStatus;
  seenByAdmin?: boolean;
  replySubject?: string;
  replyMessage?: string;
  repliedAt?: number | null;
  replyReadByStudent?: boolean;
}

export interface ManagedContact {
  id: string;
  name: string;
  roleOrEvent: string;
  email: string;
  phone: string;
  isPublic: boolean;
  createdAt: number;
}

export function normalizeContactMessageStatus(
  status: ContactMessageStatus | string
): 'New' | 'Replied' | 'Resolved' {
  if (status === 'resolved') return 'Resolved';
  if (status === 'replied') return 'Replied';
  return 'New';
}

export type AdminMessageStatusFilter = 'all' | 'New' | 'Replied' | 'Resolved';

export function countContactMessagesByStatus(messages: ContactMessage[]): {
  all: number;
  New: number;
  Replied: number;
  Resolved: number;
} {
  const counts = { all: messages.length, New: 0, Replied: 0, Resolved: 0 };
  for (const msg of messages) {
    const normalized = normalizeContactMessageStatus(msg.status);
    counts[normalized] += 1;
  }
  return counts;
}

export function filterContactMessages(
  messages: ContactMessage[],
  statusFilter: AdminMessageStatusFilter,
  query: string
): ContactMessage[] {
  const q = query.trim().toLowerCase();
  return messages.filter((msg) => {
    if (
      statusFilter !== 'all' &&
      normalizeContactMessageStatus(msg.status) !== statusFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      msg.subject.toLowerCase().includes(q) ||
      msg.message.toLowerCase().includes(q) ||
      msg.studentName.toLowerCase().includes(q) ||
      msg.registerNumber.toLowerCase().includes(q)
    );
  });
}

export function createConversationTitle(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New chat';
  if (cleaned.length <= 44) return cleaned;
  const slice = cleaned.slice(0, 44);
  const lastSpace = slice.lastIndexOf(' ');
  const cutoff = lastSpace > 20 ? lastSpace : 44;
  return `${slice.slice(0, cutoff).trimEnd()}…`;
}

export interface ConversationGroup {
  label: 'Today' | 'Yesterday' | 'Earlier';
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  now = Date.now()
): ConversationGroup[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 24 * 60 * 60 * 1000;

  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const earlier: Conversation[] = [];

  for (const conv of sorted) {
    if (conv.updatedAt >= todayMs) {
      today.push(conv);
    } else if (conv.updatedAt >= yesterdayMs) {
      yesterday.push(conv);
    } else {
      earlier.push(conv);
    }
  }

  const groups: ConversationGroup[] = [];
  if (today.length > 0) groups.push({ label: 'Today', items: today });
  if (yesterday.length > 0) groups.push({ label: 'Yesterday', items: yesterday });
  if (earlier.length > 0) groups.push({ label: 'Earlier', items: earlier });

  return groups;
}

export interface DayGroupedMessages {
  dayKey: string;
  dayLabel: string;
  items: Array<{
    conversationId: string;
    conversationTitle: string;
    deletedByStudent: boolean;
    message: ChatMessage;
  }>;
}

export function groupStudentMessagesByDay(
  conversations: Conversation[]
): DayGroupedMessages[] {
  const buckets = new Map<string, DayGroupedMessages>();

  const flat: Array<{
    conversationId: string;
    conversationTitle: string;
    deletedByStudent: boolean;
    message: ChatMessage;
  }> = [];

  for (const conv of conversations) {
    for (const msg of conv.messages) {
      flat.push({
        conversationId: conv.id,
        conversationTitle: conv.title,
        deletedByStudent: Boolean(conv.deletedByStudent),
        message: msg,
      });
    }
  }

  flat.sort((a, b) => b.message.createdAt - a.message.createdAt);

  for (const entry of flat) {
    const dt = new Date(entry.message.createdAt);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const dayKey = `${yyyy}-${mm}-${dd}`;
    const dayLabel = dt.toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    let group = buckets.get(dayKey);
    if (!group) {
      group = { dayKey, dayLabel, items: [] };
      buckets.set(dayKey, group);
    }
    group.items.push(entry);
  }

  for (const group of buckets.values()) {
    group.items.sort((a, b) => a.message.createdAt - b.message.createdAt);
  }

  return Array.from(buckets.values()).sort((a, b) =>
    b.dayKey.localeCompare(a.dayKey)
  );
}

export function filterConversations(
  conversations: Conversation[],
  query: string
): Conversation[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return conversations;
  return conversations.filter((conv) => {
    if (conv.title.toLowerCase().includes(trimmed)) return true;
    return conv.messages.some((msg) => msg.content.toLowerCase().includes(trimmed));
  });
}

export function findCourseFileSummary(
  files: UploadedFileSummary[],
  course: CourseOption
): UploadedFileSummary | undefined {
  const direct = files.find((f) => f.course === course);
  if (direct) return direct;
  const regex = new RegExp(`(?:^|[^a-z0-9])${course}(?:[^a-z0-9]|$)`, 'i');
  return files.find((f) => !f.course && regex.test(f.originalName));
}
