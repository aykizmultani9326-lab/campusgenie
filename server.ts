import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createAuthToken,
  hashPassword,
  verifyAuthToken,
  verifyEnvPasscode,
  verifyPassword,
  type AuthTokenPayload,
} from './server/auth.ts';
import {
  adminDeleteUser,
  adminUpdateUser,
  claimAdminPasscodeHash,
  createAdminUser,
  createContactMessage,
  createConversation,
  createManagedContact,
  createManagedContactsBulk,
  createUser,
  deleteAdminUser,
  deleteConversation,
  deleteManagedContact,
  deleteUploadedFile,
  findAdminByEmail,
  findUserByEmail,
  findUserById,
  findUserByRegisterNumber,
  getAdminPasscodeHash,
  getAiSystemPrompt,
  getUserConversation,
  isMongoDbConnected,
  listAllAdmins,
  listAllContactMessages,
  listAllUsers,
  listManagedContacts,
  listStudentContactMessages,
  listUploadedFiles,
  listUserConversations,
  listUserConversationsForAdmin,
  markAllContactMessagesSeenByAdmin,
  markContactMessageReplyReadByStudent,
  normalizeRegisterNumber,
  readAllUploadedFileContents,
  readAllUploadedFilesWithMeta,
  renameConversation,
  replyToContactMessage,
  saveAiSystemPrompt,
  saveConversationTurn,
  saveUploadedFile,
  testMongoConnection,
  toPublicAdmin,
  toPublicStudent,
  updateAdminLastLogin,
  updateAdminUser,
  updateContactMessageStatus,
  updateManagedContact,
  updateUserLastLogin,
  updateUserProfile,
  type StoredUser,
} from './server/storage.ts';
import {
  deleteFileFromPinecone,
  fixPineconeIndex,
  getPineconeStats,
  getPineconeSyncProgress,
  hasPineconeConfig,
  sanitizePineconeError,
  searchPinecone,
  startPineconeSyncInBackground,
  syncFileToPinecone,
  testPineconeConnection,
} from './server/pinecone.ts';
import {
  COURSE_OPTIONS,
  SEMESTER_OPTIONS,
  createConversationTitle,
  type AccountStatus,
  type ChatMessage,
  type CourseOption,
  type VerificationStatus,
} from './src/utils/chat.ts';
import {
  DEFAULT_CUSTOM_SYSTEM_PROMPT,
  buildAdminSystemInstruction,
  buildCampusSystemInstruction,
} from './src/utils/geminiPrompt.ts';
import { sanitizeDocsForStudentAI } from './src/utils/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  requireAuth(req, res, () => {
    if (req.auth?.role !== 'student') {
      res.status(403).json({ error: 'Student access required.' });
      return;
    }
    next();
  });
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  requireAuth(req, res, () => {
    if (req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    next();
  });
}

async function loadActiveStudent(
  req: AuthenticatedRequest,
  res: Response
): Promise<StoredUser | null> {
  const user = req.auth ? await findUserById(req.auth.sub) : undefined;
  if (!user) {
    res.status(401).json({ error: 'Student account not found.' });
    return null;
  }
  if (user.status === 'blocked') {
    res.status(403).json({
      error:
        'Your account has been blocked by the administrator. You cannot sign in or chat.',
    });
    return null;
  }
  return user;
}

function getEnvAdminPasscode(): string {
  return typeof process.env.ADMIN_PASSCODE === 'string'
    ? process.env.ADMIN_PASSCODE.trim()
    : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidRegisterNumber(reg: string): boolean {
  return /^[A-Za-z0-9/_-]{3,30}$/.test(reg);
}

function isValidDateOfBirth(dob: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const parsed = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.toISOString().slice(0, 10) !== dob) return false;
  return parsed.getTime() <= Date.now();
}

function isValidCourse(value: string): value is CourseOption {
  return (COURSE_OPTIONS as readonly string[]).includes(value);
}

function isValidSemester(value: string): boolean {
  return (SEMESTER_OPTIONS as readonly string[]).includes(value);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1.5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', app: 'CampusGenie' });
  });

  // --- Auth Routes ---

  app.get('/api/auth/admin-status', async (_req: Request, res: Response) => {
    try {
      const hasEnv = getEnvAdminPasscode().length > 0;
      const hasClaimed = Boolean(await getAdminPasscodeHash());
      const admins = await listAllAdmins();
      res.json({ needsSetup: !hasEnv && !hasClaimed && admins.length === 0 });
    } catch (err) {
      console.error('Admin status error:', err);
      res.status(500).json({ error: 'Unable to check admin status.' });
    }
  });

  app.post('/api/auth/admin-setup', async (req: Request, res: Response) => {
    try {
      const envPasscode = getEnvAdminPasscode();
      const admins = await listAllAdmins();
      if (envPasscode.length > 0 || (await getAdminPasscodeHash()) || admins.length > 0) {
        res.status(409).json({
          error: 'Admin passcode is already configured. Please sign in.',
        });
        return;
      }

      const passcode =
        typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (passcode.length < 6 || passcode.length > 128) {
        res.status(400).json({
          error: 'Admin passcode must be between 6 and 128 characters.',
        });
        return;
      }

      const ok = await claimAdminPasscodeHash(hashPassword(passcode));
      if (!ok) {
        res.status(409).json({
          error: 'Admin passcode was already claimed. Please sign in.',
        });
        return;
      }

      const token = createAuthToken({
        sub: 'admin-primary',
        role: 'admin',
        email: 'admin@campusgenie.local',
      });
      res.status(201).json({ token, role: 'admin' });
    } catch (err) {
      console.error('Admin setup error:', err);
      res.status(500).json({ error: 'Unable to complete admin setup.' });
    }
  });

  app.post('/api/auth/admin-login', async (req: Request, res: Response) => {
    try {
      const passcode =
        typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!passcode) {
        res.status(400).json({ error: 'Please enter the admin passcode.' });
        return;
      }

      const envPasscode = getEnvAdminPasscode();
      if (envPasscode.length > 0 && !email && verifyEnvPasscode(passcode, envPasscode)) {
        const token = createAuthToken({
          sub: 'admin-primary',
          role: 'admin',
          email: 'admin@campusgenie.local',
        });
        res.json({ token, role: 'admin' });
        return;
      }

      const admins = await listAllAdmins();
      let matchedAdmin = email ? await findAdminByEmail(email) : undefined;

      if (email) {
        if (!matchedAdmin || !verifyPassword(passcode, matchedAdmin.password)) {
          res.status(401).json({ error: 'Invalid admin email or password.' });
          return;
        }
      } else {
        matchedAdmin = admins.find((a) => verifyPassword(passcode, a.password));
        if (!matchedAdmin) {
          const storedHash = await getAdminPasscodeHash();
          if (envPasscode.length === 0 && !storedHash && admins.length === 0) {
            res.status(400).json({
              error: 'Admin passcode is not set up yet. Complete first-time setup.',
            });
            return;
          }
          if (!storedHash || !verifyPassword(passcode, storedHash)) {
            res.status(401).json({ error: 'Invalid admin passcode.' });
            return;
          }
        }
      }

      if (matchedAdmin) {
        await updateAdminLastLogin(matchedAdmin.id);
      }

      const token = createAuthToken({
        sub: matchedAdmin?.id ?? 'admin-primary',
        role: 'admin',
        email: matchedAdmin?.email ?? 'admin@campusgenie.local',
      });
      res.json({ token, role: 'admin' });
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Unable to sign in as admin.' });
    }
  });

  app.post('/api/auth/student-signup', async (req: Request, res: Response) => {
    try {
      const firstName =
        typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
      const lastName =
        typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
      const registerNumber =
        typeof req.body?.registerNumber === 'string'
          ? normalizeRegisterNumber(req.body.registerNumber)
          : '';
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().toLowerCase()
          : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const dateOfBirth =
        typeof req.body?.dateOfBirth === 'string'
          ? req.body.dateOfBirth.trim()
          : '';
      const course =
        typeof req.body?.course === 'string' ? req.body.course.trim() : '';
      const semester =
        typeof req.body?.semester === 'string'
          ? req.body.semester.trim()
          : typeof req.body?.semester === 'number'
          ? String(req.body.semester)
          : '';

      if (firstName.length < 1 || firstName.length > 50) {
        res
          .status(400)
          .json({ error: 'First name must be between 1 and 50 characters.' });
        return;
      }
      if (lastName.length < 1 || lastName.length > 50) {
        res
          .status(400)
          .json({ error: 'Last name must be between 1 and 50 characters.' });
        return;
      }
      if (!isValidRegisterNumber(registerNumber)) {
        res.status(400).json({
          error:
            'Register number must be 3–30 characters (letters, numbers, -, _, or /).',
        });
        return;
      }
      if (!isValidEmail(email) || email.length > 120) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res
          .status(400)
          .json({ error: 'Password must be at least 6 characters long.' });
        return;
      }
      if (!isValidDateOfBirth(dateOfBirth)) {
        res.status(400).json({ error: 'Please select a valid date of birth.' });
        return;
      }
      if (!isValidCourse(course)) {
        res
          .status(400)
          .json({ error: 'Please select a valid course (BCA, BBA, BTech, or BSc).' });
        return;
      }
      if (!isValidSemester(semester)) {
        res.status(400).json({ error: 'Please select a semester between 1 and 8.' });
        return;
      }

      if (await findUserByRegisterNumber(registerNumber)) {
        res.status(409).json({
          error: 'A student account with this Register Number already exists.',
        });
        return;
      }
      if (await findUserByEmail(email)) {
        res.status(409).json({
          error: 'A student account with this email already exists.',
        });
        return;
      }

      const user = await createUser({
        firstName,
        lastName,
        registerNumber,
        email,
        passwordHash: hashPassword(password),
        dateOfBirth,
        course,
        semester,
      });

      const token = createAuthToken({
        sub: user.id,
        role: 'student',
        email: user.email,
      });

      res.status(201).json({
        token,
        role: 'student',
        user: toPublicStudent(user),
      });
    } catch (err) {
      console.error('Student signup error:', err);
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists') || msg.includes('E11000')) {
        res.status(409).json({
          error: msg.includes('Register Number')
            ? msg
            : 'Register Number or email is already registered.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to create student account.' });
    }
  });

  app.post('/api/auth/student-login', async (req: Request, res: Response) => {
    try {
      const registerNumber =
        typeof req.body?.registerNumber === 'string'
          ? normalizeRegisterNumber(req.body.registerNumber)
          : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';

      if (!registerNumber || !password) {
        res
          .status(400)
          .json({ error: 'Register Number and password are required.' });
        return;
      }

      const user = await findUserByRegisterNumber(registerNumber);
      if (!user || !verifyPassword(password, user.password)) {
        res
          .status(401)
          .json({ error: 'Invalid Register Number or password.' });
        return;
      }

      if (user.status === 'blocked') {
        res.status(403).json({
          error:
            'Your account has been blocked by the administrator. You cannot sign in or chat.',
        });
        return;
      }

      const updatedUser = (await updateUserLastLogin(user.id)) ?? user;

      const token = createAuthToken({
        sub: updatedUser.id,
        role: 'student',
        email: updatedUser.email,
      });

      res.json({
        token,
        role: 'student',
        user: toPublicStudent(updatedUser),
      });
    } catch (err) {
      console.error('Student login error:', err);
      res.status(500).json({ error: 'Unable to sign in.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.auth?.role === 'admin') {
        res.json({ role: 'admin' });
        return;
      }
      const user = await loadActiveStudent(req, res);
      if (!user) return;
      res.json({ role: 'student', user: toPublicStudent(user) });
    } catch (err) {
      console.error('Auth me error:', err);
      res.status(500).json({ error: 'Unable to fetch current account.' });
    }
  });

  // --- Student Profile Routes ---

  app.get('/api/profile', requireStudent, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await loadActiveStudent(req, res);
      if (!user) return;
      res.json({ user: toPublicStudent(user) });
    } catch (err) {
      console.error('Get profile error:', err);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  app.patch('/api/profile', requireStudent, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const activeUser = await loadActiveStudent(req, res);
      if (!activeUser) return;

      const firstName =
        typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
      const lastName =
        typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
      const dateOfBirth =
        typeof req.body?.dateOfBirth === 'string'
          ? req.body.dateOfBirth.trim()
          : '';
      const course =
        typeof req.body?.course === 'string' ? req.body.course.trim() : '';
      const semester =
        typeof req.body?.semester === 'string'
          ? req.body.semester.trim()
          : typeof req.body?.semester === 'number'
          ? String(req.body.semester)
          : '';

      if (firstName.length < 1 || firstName.length > 50) {
        res
          .status(400)
          .json({ error: 'First name must be between 1 and 50 characters.' });
        return;
      }
      if (lastName.length < 1 || lastName.length > 50) {
        res
          .status(400)
          .json({ error: 'Last name must be between 1 and 50 characters.' });
        return;
      }
      if (!isValidDateOfBirth(dateOfBirth)) {
        res.status(400).json({ error: 'Please select a valid date of birth.' });
        return;
      }
      if (!isValidCourse(course)) {
        res
          .status(400)
          .json({ error: 'Please select a valid course (BCA, BBA, BTech, or BSc).' });
        return;
      }
      if (!isValidSemester(semester)) {
        res.status(400).json({ error: 'Please select a semester between 1 and 8.' });
        return;
      }

      const updated = await updateUserProfile(activeUser.id, {
        firstName,
        lastName,
        dateOfBirth,
        course,
        semester,
      });
      if (!updated) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }
      res.json({ user: toPublicStudent(updated) });
    } catch (err) {
      console.error('Update profile error:', err);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  // --- Student Conversation History Routes ---

  app.get(
    '/api/conversations',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const conversations = await listUserConversations(user.id);
        res.json({ conversations });
      } catch (err) {
        console.error('List conversations error:', err);
        res.status(500).json({ error: 'Unable to load conversations.' });
      }
    }
  );

  app.post(
    '/api/conversations',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const title =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 80)
            : 'New chat';
        const conversation = await createConversation(user.id, title);
        res.status(201).json({ conversation });
      } catch (err) {
        console.error('Create conversation error:', err);
        res.status(500).json({ error: 'Unable to create conversation.' });
      }
    }
  );

  app.patch(
    '/api/conversations/:id',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const title =
          typeof req.body?.title === 'string' ? req.body.title.trim() : '';
        if (!title || title.length > 80) {
          res
            .status(400)
            .json({ error: 'Chat title must be between 1 and 80 characters.' });
          return;
        }

        const updated = await renameConversation(user.id, req.params.id, title);
        if (!updated) {
          res.status(404).json({ error: 'Conversation not found.' });
          return;
        }
        res.json({ conversation: updated });
      } catch (err) {
        console.error('Rename conversation error:', err);
        res.status(500).json({ error: 'Unable to rename conversation.' });
      }
    }
  );

  app.delete(
    '/api/conversations/:id',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const deleted = await deleteConversation(user.id, req.params.id);
        if (!deleted) {
          res.status(404).json({ error: 'Conversation not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        console.error('Delete conversation error:', err);
        res.status(500).json({ error: 'Unable to delete conversation.' });
      }
    }
  );

  // --- Student Contact Admin Routes ---

  app.get(
    '/api/contact-admin',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const messages = await listStudentContactMessages(user.id);
        res.json({ messages });
      } catch (err) {
        console.error('List student contact messages error:', err);
        res.status(500).json({ error: 'Unable to load sent messages.' });
      }
    }
  );

  app.post(
    '/api/contact-admin',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;

        const subject =
          typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
        const message =
          typeof req.body?.message === 'string' ? req.body.message.trim() : '';

        if (!subject || subject.length > 120) {
          res
            .status(400)
            .json({ error: 'Subject must be between 1 and 120 characters.' });
          return;
        }
        if (!message || message.length > 4000) {
          res
            .status(400)
            .json({ error: 'Message must be between 1 and 4,000 characters.' });
          return;
        }

        const saved = await createContactMessage({
          studentId: user.id,
          studentName: `${user.firstName} ${user.lastName}`.trim(),
          registerNumber: user.registerNumber,
          subject,
          message,
        });

        res.status(201).json({ message: saved });
      } catch (err) {
        console.error('Create contact message error:', err);
        res.status(500).json({ error: 'Unable to send message to Admin.' });
      }
    }
  );

  app.post(
    '/api/contact-admin/:id/read',
    requireStudent,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await loadActiveStudent(req, res);
        if (!user) return;
        const updated = await markContactMessageReplyReadByStudent(
          user.id,
          req.params.id
        );
        if (!updated) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        res.json({ message: updated });
      } catch (err) {
        console.error('Mark reply read error:', err);
        res.status(500).json({ error: 'Unable to mark reply as read.' });
      }
    }
  );

  // --- Student Gemini Chat Route (Backend-Only with PII Security Filtering) ---

  app.post('/api/chat', requireStudent, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await loadActiveStudent(req, res);
      if (!user) return;

      const messageText =
        typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const requestedConvId =
        typeof req.body?.conversationId === 'string' ? req.body.conversationId : '';
      const regenerate = req.body?.regenerate === true;

      if (!messageText || messageText.length > 4000) {
        res
          .status(400)
          .json({ error: 'Please enter a message under 4,000 characters.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      let conversation = requestedConvId
        ? await getUserConversation(user.id, requestedConvId)
        : null;

      if (requestedConvId && !conversation) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }

      if (!conversation) {
        conversation = await createConversation(
          user.id,
          createConversationTitle(messageText)
        );
      }

      let priorMessages = [...conversation.messages];
      let userMessage: ChatMessage;

      if (regenerate) {
        if (priorMessages[priorMessages.length - 1]?.role === 'assistant') {
          priorMessages = priorMessages.slice(0, -1);
        }
        const lastUser = [...priorMessages].reverse().find((m) => m.role === 'user');
        if (lastUser) {
          userMessage = lastUser;
        } else {
          userMessage = {
            id: `msg-${crypto.randomUUID()}`,
            role: 'user',
            content: messageText,
            createdAt: Date.now(),
          };
          priorMessages.push(userMessage);
        }
      } else {
        userMessage = {
          id: `msg-${crypto.randomUUID()}`,
          role: 'user',
          content: messageText,
          createdAt: Date.now(),
        };
        priorMessages.push(userMessage);
      }

      const [rawDocs, managedContacts, customPrompt] = await Promise.all([
        readAllUploadedFileContents(),
        listManagedContacts(),
        getAiSystemPrompt(),
      ]);

      // Server-side PII enforcement: strip all private phones, emails, DOB, reg no, and passwords before sending to Gemini
      const { sanitizedDocs, publicContacts } = sanitizeDocsForStudentAI(
        rawDocs,
        managedContacts
      );

      // Search Pinecone to give Gemini only the matching parts for this question
      let aiSourceDocs = sanitizedDocs;
      if (hasPineconeConfig()) {
        try {
          const matchingChunks = await searchPinecone(userMessage.content, {
            course: user.course,
            semester: user.semester,
            topK: 5,
          });
          if (matchingChunks.length > 0) {
            aiSourceDocs = matchingChunks.map((chunk, idx) => ({
              filename: `${chunk.filename} [Course: ${chunk.course} | Semester: ${chunk.semester} | Section: ${chunk.section} (#${idx + 1})]`,
              content: chunk.text,
            }));
          }
        } catch (pineconeErr) {
          console.error('Pinecone search error, falling back to full sanitized docs:', pineconeErr);
        }
      }

      const systemInstruction = buildCampusSystemInstruction(
        {
          firstName: user.firstName,
          course: user.course,
          semester: user.semester,
        },
        aiSourceDocs,
        {
          customPrompt,
          publicContacts,
        }
      );

      const turns = priorMessages.map((msg) =>
        msg.role === 'assistant'
          ? {
              type: 'model_output' as const,
              content: [{ type: 'text' as const, text: msg.content }],
            }
          : {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: msg.content }],
            }
      );

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: turns,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const replyText =
        interaction.output_text?.trim() ||
        'Sorry, I could not generate a response right now.';

      const assistantMessage: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: 'assistant',
        content: replyText,
        createdAt: Date.now(),
      };

      const nextMessages = [...priorMessages, assistantMessage];
      const updatedConv = await saveConversationTurn({
        userId: user.id,
        conversationId: conversation.id,
        titleIfNew: createConversationTitle(userMessage.content),
        messages: nextMessages,
      });

      res.json({
        conversation: updatedConv,
        userMessage,
        assistantMessage,
      });
    } catch (err) {
      console.error('Gemini API error:', err);
      const errStatus =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : undefined;
      const rawMsg = err instanceof Error ? err.message : 'Gemini API request failed.';
      const status =
        errStatus === 429 ||
        rawMsg.includes('429') ||
        rawMsg.includes('RESOURCE_EXHAUSTED') ||
        rawMsg.toLowerCase().includes('rate limit')
          ? 429
          : errStatus === 403 ||
            rawMsg.includes('API_KEY_INVALID') ||
            rawMsg.includes('PERMISSION_DENIED')
          ? 502
          : 500;
      res.status(status).json({
        error:
          status === 429
            ? 'Gemini API rate limit reached. Please wait a moment and try again.'
            : 'Unable to reach the Gemini service right now. Please check Settings > Secrets if the issue persists.',
      });
    }
  });

  // --- Admin File Management Routes ---

  app.get('/api/admin/files', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const files = await listUploadedFiles();
      res.json({ files });
    } catch (err) {
      console.error('Admin list files error:', err);
      res.status(500).json({ error: 'Unable to load files.' });
    }
  });

  app.post('/api/admin/files', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const filename =
        typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
      const content =
        typeof req.body?.content === 'string' ? req.body.content : '';
      const rawCourse =
        typeof req.body?.course === 'string' ? req.body.course.trim() : '';
      const replaceFileId =
        typeof req.body?.replaceFileId === 'string'
          ? req.body.replaceFileId.trim()
          : undefined;

      if (rawCourse && !isValidCourse(rawCourse)) {
        res.status(400).json({ error: 'Invalid course selection.' });
        return;
      }

      if (!filename || !filename.toLowerCase().endsWith('.txt')) {
        res.status(400).json({ error: 'Only .txt files are allowed.' });
        return;
      }
      if (!content.trim()) {
        res.status(400).json({ error: 'Uploaded .txt file cannot be empty.' });
        return;
      }
      if (Buffer.byteLength(content, 'utf8') > 1_000_000) {
        res.status(400).json({ error: 'File size must be 1 MB or less.' });
        return;
      }

      // Identify any existing file(s) that will be replaced so their old Pinecone records are deleted
      const replacedFileIds = new Set<string>();
      if (replaceFileId) {
        replacedFileIds.add(replaceFileId);
      } else if (rawCourse) {
        const currentFiles = await listUploadedFiles();
        for (const existing of currentFiles) {
          if (existing.course === rawCourse) {
            replacedFileIds.add(existing.id);
          }
        }
      }

      const file = await saveUploadedFile({
        originalName: filename,
        content,
        course: rawCourse ? (rawCourse as CourseOption) : undefined,
        replaceFileId,
      });

      // Split by course, section and semester, then save into Pinecone
      let pineconeWarning: string | undefined;
      if (hasPineconeConfig()) {
        try {
          for (const oldId of replacedFileIds) {
            await deleteFileFromPinecone(oldId);
          }
          await syncFileToPinecone({
            fileId: file.id,
            filename: file.originalName,
            content,
            course: file.course,
          });
        } catch (pineconeErr) {
          pineconeWarning = sanitizePineconeError(pineconeErr);
          console.error('Pinecone sync warning after file upload:', pineconeWarning);
        }
      }

      res.status(201).json({ file, pineconeWarning });
    } catch (err) {
      console.error('Admin upload file error:', err);
      res.status(500).json({ error: 'Unable to upload file.' });
    }
  });

  app.delete(
    '/api/admin/files/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const deleted = await deleteUploadedFile(req.params.id);
        if (!deleted) {
          res.status(404).json({ error: 'File not found.' });
          return;
        }

        // Delete old records from Pinecone when a file is deleted
        if (hasPineconeConfig()) {
          try {
            await deleteFileFromPinecone(req.params.id);
          } catch (pineconeErr) {
            console.error('Pinecone delete warning after file deletion:', sanitizePineconeError(pineconeErr));
          }
        }

        res.json({ deleted: true });
      } catch (err) {
        console.error('Admin delete file error:', err);
        res.status(500).json({ error: 'Unable to delete file.' });
      }
    }
  );

  // --- Pinecone Integration Routes ---

  app.get('/api/admin/pinecone/status', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const stats = await getPineconeStats();
      res.json(stats);
    } catch (err) {
      res.json({
        configured: false,
        totalRecordCount: 0,
        reason: sanitizePineconeError(err),
      });
    }
  });

  app.post('/api/admin/pinecone/test', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await testPineconeConnection();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        testedAt: new Date().toLocaleTimeString(),
        reason: sanitizePineconeError(err),
      });
    }
  });

  app.get('/api/admin/pinecone/sync-status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getPineconeSyncProgress());
  });

  app.post('/api/admin/pinecone/sync', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const allFiles = await readAllUploadedFilesWithMeta();
      const started = startPineconeSyncInBackground(allFiles);
      res.status(202).json({
        success: true,
        started: true,
        alreadyRunning: started.alreadyRunning,
        progress: started.progress,
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        syncedFiles: 0,
        totalChunks: 0,
        testedAt: new Date().toLocaleTimeString(),
        reason: sanitizePineconeError(err),
      });
    }
  });

  app.post('/api/admin/pinecone/fix-index', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await fixPineconeIndex();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        testedAt: new Date().toLocaleTimeString(),
        reason: sanitizePineconeError(err),
      });
    }
  });

  // --- Admin User & Admin Account Management Routes ---

  app.get('/api/admin/db-status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      connected: isMongoDbConnected(),
    });
  });

  app.post('/api/admin/test-db', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await testMongoConnection();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        reason: err instanceof Error ? err.message : 'Database test encountered an unexpected error.',
      });
    }
  });

  app.get('/api/admin/users', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [users, admins] = await Promise.all([listAllUsers(), listAllAdmins()]);
      res.json({
        users: users.map(toPublicStudent),
        admins: admins.map(toPublicAdmin),
      });
    } catch (err) {
      console.error('Admin list users error:', err);
      res.status(500).json({ error: 'Unable to load users and admins.' });
    }
  });

  app.post('/api/admin/users', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const firstName =
        typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
      const lastName =
        typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
      const registerNumber =
        typeof req.body?.registerNumber === 'string'
          ? normalizeRegisterNumber(req.body.registerNumber)
          : '';
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().toLowerCase()
          : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const dateOfBirth =
        typeof req.body?.dateOfBirth === 'string'
          ? req.body.dateOfBirth.trim()
          : '';
      const course =
        typeof req.body?.course === 'string' ? req.body.course.trim() : '';
      const semester =
        typeof req.body?.semester === 'string'
          ? req.body.semester.trim()
          : typeof req.body?.semester === 'number'
          ? String(req.body.semester)
          : '';

      if (firstName.length < 1 || firstName.length > 50) {
        res
          .status(400)
          .json({ error: 'First name must be between 1 and 50 characters.' });
        return;
      }
      if (lastName.length < 1 || lastName.length > 50) {
        res
          .status(400)
          .json({ error: 'Last name must be between 1 and 50 characters.' });
        return;
      }
      if (!isValidRegisterNumber(registerNumber)) {
        res.status(400).json({
          error:
            'Register number must be 3–30 characters (letters, numbers, -, _, or /).',
        });
        return;
      }
      if (!isValidEmail(email) || email.length > 120) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res
          .status(400)
          .json({ error: 'Password must be at least 6 characters long.' });
        return;
      }
      if (!isValidDateOfBirth(dateOfBirth)) {
        res.status(400).json({ error: 'Please select a valid date of birth.' });
        return;
      }
      if (!isValidCourse(course)) {
        res
          .status(400)
          .json({ error: 'Please select a valid course (BCA, BBA, BTech, or BSc).' });
        return;
      }
      if (!isValidSemester(semester)) {
        res.status(400).json({ error: 'Please select a semester between 1 and 8.' });
        return;
      }

      if (await findUserByRegisterNumber(registerNumber)) {
        res.status(409).json({
          error: 'A student account with this Register Number already exists.',
        });
        return;
      }
      if (await findUserByEmail(email)) {
        res.status(409).json({
          error: 'A student account with this email already exists.',
        });
        return;
      }

      const user = await createUser({
        firstName,
        lastName,
        registerNumber,
        email,
        passwordHash: hashPassword(password),
        dateOfBirth,
        course,
        semester,
      });

      res.status(201).json({ user: toPublicStudent(user) });
    } catch (err) {
      console.error('Admin create student error:', err);
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists') || msg.includes('E11000')) {
        res.status(409).json({ error: msg });
        return;
      }
      res.status(500).json({ error: 'Unable to create student account.' });
    }
  });

  app.patch(
    '/api/admin/users/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updates: {
          firstName?: string;
          lastName?: string;
          registerNumber?: string;
          email?: string;
          dateOfBirth?: string;
          course?: CourseOption;
          semester?: string;
          passwordHash?: string;
          verificationStatus?: VerificationStatus;
          status?: AccountStatus;
        } = {};

        if (req.body?.firstName !== undefined) {
          const fn = typeof req.body.firstName === 'string' ? req.body.firstName.trim() : '';
          if (fn.length < 1 || fn.length > 50) {
            res
              .status(400)
              .json({ error: 'First name must be between 1 and 50 characters.' });
            return;
          }
          updates.firstName = fn;
        }

        if (req.body?.lastName !== undefined) {
          const ln = typeof req.body.lastName === 'string' ? req.body.lastName.trim() : '';
          if (ln.length < 1 || ln.length > 50) {
            res
              .status(400)
              .json({ error: 'Last name must be between 1 and 50 characters.' });
            return;
          }
          updates.lastName = ln;
        }

        if (req.body?.registerNumber !== undefined) {
          const reg =
            typeof req.body.registerNumber === 'string'
              ? normalizeRegisterNumber(req.body.registerNumber)
              : '';
          if (!isValidRegisterNumber(reg)) {
            res.status(400).json({ error: 'Please enter a valid register number.' });
            return;
          }
          updates.registerNumber = reg;
        }

        if (req.body?.email !== undefined) {
          const email =
            typeof req.body.email === 'string'
              ? req.body.email.trim().toLowerCase()
              : '';
          if (!isValidEmail(email) || email.length > 120) {
            res.status(400).json({ error: 'Please enter a valid email address.' });
            return;
          }
          updates.email = email;
        }

        if (req.body?.dateOfBirth !== undefined) {
          const dob =
            typeof req.body.dateOfBirth === 'string' ? req.body.dateOfBirth.trim() : '';
          if (!isValidDateOfBirth(dob)) {
            res.status(400).json({ error: 'Please select a valid date of birth.' });
            return;
          }
          updates.dateOfBirth = dob;
        }

        if (req.body?.course !== undefined) {
          const course =
            typeof req.body.course === 'string' ? req.body.course.trim() : '';
          if (!isValidCourse(course)) {
            res
              .status(400)
              .json({ error: 'Please select a valid course (BCA, BBA, BTech, or BSc).' });
            return;
          }
          updates.course = course;
        }

        if (req.body?.semester !== undefined) {
          const semester =
            typeof req.body.semester === 'string'
              ? req.body.semester.trim()
              : String(req.body.semester ?? '');
          if (!isValidSemester(semester)) {
            res.status(400).json({ error: 'Please select a semester between 1 and 8.' });
            return;
          }
          updates.semester = semester;
        }

        if (req.body?.password !== undefined) {
          const pw = typeof req.body.password === 'string' ? req.body.password : '';
          if (pw.length < 6 || pw.length > 128) {
            res
              .status(400)
              .json({ error: 'New password must be at least 6 characters long.' });
            return;
          }
          updates.passwordHash = hashPassword(pw);
        }

        if (req.body?.verificationStatus !== undefined) {
          if (
            req.body.verificationStatus !== 'pending' &&
            req.body.verificationStatus !== 'verified'
          ) {
            res.status(400).json({ error: 'Invalid verification status.' });
            return;
          }
          updates.verificationStatus = req.body.verificationStatus;
        }

        if (req.body?.status !== undefined) {
          if (req.body.status !== 'active' && req.body.status !== 'blocked') {
            res.status(400).json({ error: 'Invalid account status.' });
            return;
          }
          updates.status = req.body.status;
        }

        if (Object.keys(updates).length === 0) {
          res.status(400).json({ error: 'No valid updates provided.' });
          return;
        }

        const updated = await adminUpdateUser(req.params.id, updates);
        if (!updated) {
          res.status(404).json({ error: 'Student account not found.' });
          return;
        }
        res.json({ user: toPublicStudent(updated) });
      } catch (err) {
        console.error('Admin update user error:', err);
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('already exists')) {
          res.status(409).json({ error: msg });
          return;
        }
        res.status(500).json({ error: 'Unable to update student account.' });
      }
    }
  );

  app.delete(
    '/api/admin/users/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const deleted = await adminDeleteUser(req.params.id);
        if (!deleted) {
          res.status(404).json({ error: 'Student account not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        console.error('Admin delete user error:', err);
        res.status(500).json({ error: 'Unable to delete student account.' });
      }
    }
  );

  app.post('/api/admin/admins', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const firstName =
        typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
      const lastName =
        typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().toLowerCase()
          : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';

      if (firstName.length < 1 || firstName.length > 50) {
        res.status(400).json({ error: 'First name must be between 1 and 50 characters.' });
        return;
      }
      if (lastName.length < 1 || lastName.length > 50) {
        res.status(400).json({ error: 'Last name must be between 1 and 50 characters.' });
        return;
      }
      if (!isValidEmail(email) || email.length > 120) {
        res.status(400).json({ error: 'Please enter a valid admin email address.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }

      const admin = await createAdminUser({
        firstName,
        lastName,
        email,
        passwordHash: hashPassword(password),
      });
      res.status(201).json({ admin: toPublicAdmin(admin) });
    } catch (err) {
      console.error('Create admin error:', err);
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('already exists') || msg.includes('E11000')) {
        res.status(409).json({ error: msg });
        return;
      }
      res.status(500).json({ error: 'Unable to create admin account.' });
    }
  });

  app.patch(
    '/api/admin/admins/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updates: {
          firstName?: string;
          lastName?: string;
          email?: string;
          passwordHash?: string;
        } = {};

        if (req.body?.firstName !== undefined) {
          const fn = typeof req.body.firstName === 'string' ? req.body.firstName.trim() : '';
          if (fn.length < 1 || fn.length > 50) {
            res.status(400).json({ error: 'First name must be between 1 and 50 characters.' });
            return;
          }
          updates.firstName = fn;
        }
        if (req.body?.lastName !== undefined) {
          const ln = typeof req.body.lastName === 'string' ? req.body.lastName.trim() : '';
          if (ln.length < 1 || ln.length > 50) {
            res.status(400).json({ error: 'Last name must be between 1 and 50 characters.' });
            return;
          }
          updates.lastName = ln;
        }
        if (req.body?.email !== undefined) {
          const email =
            typeof req.body.email === 'string'
              ? req.body.email.trim().toLowerCase()
              : '';
          if (!isValidEmail(email) || email.length > 120) {
            res.status(400).json({ error: 'Please enter a valid admin email address.' });
            return;
          }
          updates.email = email;
        }
        if (req.body?.password !== undefined) {
          const pw = typeof req.body.password === 'string' ? req.body.password : '';
          if (pw.length < 6 || pw.length > 128) {
            res.status(400).json({ error: 'New password must be at least 6 characters long.' });
            return;
          }
          updates.passwordHash = hashPassword(pw);
        }

        if (Object.keys(updates).length === 0) {
          res.status(400).json({ error: 'No valid updates provided.' });
          return;
        }

        const updated = await updateAdminUser(req.params.id, updates);
        if (!updated) {
          res.status(404).json({ error: 'Admin account not found.' });
          return;
        }
        res.json({ admin: toPublicAdmin(updated) });
      } catch (err) {
        console.error('Update admin error:', err);
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('already exists')) {
          res.status(409).json({ error: msg });
          return;
        }
        res.status(500).json({ error: 'Unable to update admin account.' });
      }
    }
  );

  app.delete(
    '/api/admin/admins/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await deleteAdminUser(req.params.id);
        if (!result.deleted) {
          if (result.reason === 'last_admin') {
            res.status(400).json({ error: 'The last admin cannot be deleted.' });
            return;
          }
          res.status(404).json({ error: 'Admin account not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        console.error('Delete admin error:', err);
        res.status(500).json({ error: 'Unable to delete admin account.' });
      }
    }
  );

  // --- Admin Chat Management Routes ---

  app.get(
    '/api/admin/users/:id/conversations',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = await findUserById(req.params.id);
        if (!user) {
          res.status(404).json({ error: 'Student account not found.' });
          return;
        }
        const conversations = await listUserConversationsForAdmin(user.id);
        res.json({
          user: toPublicStudent(user),
          conversations,
        });
      } catch (err) {
        console.error('Admin user conversations error:', err);
        res.status(500).json({ error: 'Unable to load student chat history.' });
      }
    }
  );

  // --- Admin Security / Public Contacts Routes ---

  app.get(
    '/api/admin/security/contacts',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const contacts = await listManagedContacts();
        res.json({ contacts });
      } catch (err) {
        console.error('Admin list contacts error:', err);
        res.status(500).json({ error: 'Unable to load contacts.' });
      }
    }
  );

  app.post(
    '/api/admin/security/contacts',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        const roleOrEvent =
          typeof req.body?.roleOrEvent === 'string' ? req.body.roleOrEvent.trim() : '';
        const email =
          typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
        const isPublic = req.body?.isPublic === true;

        if (!name || name.length > 80) {
          res.status(400).json({ error: 'Contact name is required (max 80 chars).' });
          return;
        }
        if (!roleOrEvent || roleOrEvent.length > 100) {
          res.status(400).json({ error: 'Role or event label is required.' });
          return;
        }
        if (email && (!isValidEmail(email) || email.length > 120)) {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }
        if (phone && phone.length > 30) {
          res.status(400).json({ error: 'Phone number is too long.' });
          return;
        }
        if (!email && !phone) {
          res.status(400).json({ error: 'Provide at least an email or phone number.' });
          return;
        }

        const contact = await createManagedContact({
          name,
          roleOrEvent,
          email,
          phone,
          isPublic,
        });
        res.status(201).json({ contact });
      } catch (err) {
        console.error('Admin create contact error:', err);
        res.status(500).json({ error: 'Unable to save contact.' });
      }
    }
  );

  app.post(
    '/api/admin/security/contacts/bulk',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const rawList = Array.isArray(req.body?.contacts) ? req.body.contacts : null;
        if (!rawList || rawList.length === 0 || rawList.length > 200) {
          res
            .status(400)
            .json({ error: 'Provide between 1 and 200 contacts to save.' });
          return;
        }

        const sanitized: Array<{
          name: string;
          roleOrEvent: string;
          email: string;
          phone: string;
          isPublic: boolean;
        }> = [];

        for (const item of rawList) {
          const name = typeof item?.name === 'string' ? item.name.trim() : '';
          const roleOrEvent =
            typeof item?.roleOrEvent === 'string' && item.roleOrEvent.trim()
              ? item.roleOrEvent.trim()
              : 'Campus Contact';
          const email =
            typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
          const phone = typeof item?.phone === 'string' ? item.phone.trim() : '';
          const isPublic = item?.isPublic !== false;

          if (!name || name.length > 80) {
            res.status(400).json({ error: 'Every contact must have a valid name.' });
            return;
          }
          if (email && (!isValidEmail(email) || email.length > 120)) {
            res
              .status(400)
              .json({ error: `Invalid email address for "${name}".` });
            return;
          }
          if (!email && !phone) {
            res.status(400).json({
              error: `Provide at least an email or phone number for "${name}".`,
            });
            return;
          }

          sanitized.push({
            name,
            roleOrEvent: roleOrEvent.slice(0, 100),
            email,
            phone: phone.slice(0, 30),
            isPublic,
          });
        }

        const contacts = await createManagedContactsBulk(sanitized);
        res.status(201).json({ contacts });
      } catch (err) {
        console.error('Admin bulk create contacts error:', err);
        res.status(500).json({ error: 'Unable to save imported contacts.' });
      }
    }
  );

  app.patch(
    '/api/admin/security/contacts/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updates: { isPublic?: boolean } = {};
        if (typeof req.body?.isPublic === 'boolean') {
          updates.isPublic = req.body.isPublic;
        }
        if (Object.keys(updates).length === 0) {
          res.status(400).json({ error: 'No valid contact updates provided.' });
          return;
        }
        const updated = await updateManagedContact(req.params.id, updates);
        if (!updated) {
          res.status(404).json({ error: 'Contact not found.' });
          return;
        }
        res.json({ contact: updated });
      } catch (err) {
        console.error('Admin update contact error:', err);
        res.status(500).json({ error: 'Unable to update contact.' });
      }
    }
  );

  app.delete(
    '/api/admin/security/contacts/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const deleted = await deleteManagedContact(req.params.id);
        if (!deleted) {
          res.status(404).json({ error: 'Contact not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        console.error('Admin delete contact error:', err);
        res.status(500).json({ error: 'Unable to delete contact.' });
      }
    }
  );

  // --- Admin AI System Prompt Routes ---

  app.get(
    '/api/admin/system-prompt',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const prompt = await getAiSystemPrompt();
        res.json({
          prompt,
          defaultPrompt: DEFAULT_CUSTOM_SYSTEM_PROMPT,
        });
      } catch (err) {
        console.error('Admin get system prompt error:', err);
        res.status(500).json({ error: 'Unable to load AI system prompt.' });
      }
    }
  );

  app.put(
    '/api/admin/system-prompt',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const prompt =
          typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
        if (prompt.length < 10 || prompt.length > 8000) {
          res.status(400).json({
            error: 'System prompt must be between 10 and 8,000 characters.',
          });
          return;
        }
        const saved = await saveAiSystemPrompt(prompt);
        res.json({ prompt: saved });
      } catch (err) {
        console.error('Admin save system prompt error:', err);
        res.status(500).json({ error: 'Unable to save AI system prompt.' });
      }
    }
  );

  // --- Admin Messages & Reply Routes ---

  app.get('/api/admin/messages', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const messages = await listAllContactMessages();
      res.json({ messages });
    } catch (err) {
      console.error('Admin list messages error:', err);
      res.status(500).json({ error: 'Unable to load messages.' });
    }
  });

  app.post(
    '/api/admin/messages/mark-seen',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        await markAllContactMessagesSeenByAdmin();
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin mark messages seen error:', err);
        res.status(500).json({ error: 'Unable to mark messages as seen.' });
      }
    }
  );

  app.post(
    '/api/admin/messages/:id/reply',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const subject =
          typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
        const message =
          typeof req.body?.message === 'string' ? req.body.message.trim() : '';

        if (!subject || subject.length > 150) {
          res
            .status(400)
            .json({ error: 'Reply subject must be between 1 and 150 characters.' });
          return;
        }
        if (!message || message.length > 4000) {
          res
            .status(400)
            .json({ error: 'Reply message must be between 1 and 4,000 characters.' });
          return;
        }

        const updated = await replyToContactMessage(req.params.id, {
          replySubject: subject,
          replyMessage: message,
        });
        if (!updated) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        res.json({ message: updated });
      } catch (err) {
        console.error('Admin reply message error:', err);
        res.status(500).json({ error: 'Unable to send reply.' });
      }
    }
  );

  app.patch(
    '/api/admin/messages/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const status = req.body?.status;
        if (
          status !== 'new' &&
          status !== 'pending' &&
          status !== 'replied' &&
          status !== 'resolved'
        ) {
          res
            .status(400)
            .json({ error: 'Status must be new, replied, or resolved.' });
          return;
        }
        const updated = await updateContactMessageStatus(req.params.id, status);
        if (!updated) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        res.json({ message: updated });
      } catch (err) {
        console.error('Admin update message status error:', err);
        res.status(500).json({ error: 'Unable to update message status.' });
      }
    }
  );

  app.post(
    '/api/admin/chat',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const messageText =
          typeof req.body?.message === 'string' ? req.body.message.trim() : '';
        const rawHistory: unknown[] = Array.isArray(req.body?.history)
          ? req.body.history
          : [];

        if (!messageText || messageText.length > 4000) {
          res
            .status(400)
            .json({ error: 'Please enter a question under 4,000 characters.' });
          return;
        }

        if (!process.env.GEMINI_API_KEY) {
          res.status(503).json({
            error:
              'Gemini API key is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.',
          });
          return;
        }

        const [uploadedDocs, customPrompt] = await Promise.all([
          readAllUploadedFileContents(),
          getAiSystemPrompt(),
        ]);

        let aiSourceDocs = uploadedDocs;
        if (hasPineconeConfig()) {
          try {
            const matchingChunks = await searchPinecone(messageText, { topK: 5 });
            if (matchingChunks.length > 0) {
              aiSourceDocs = matchingChunks.map((chunk, idx) => ({
                filename: `${chunk.filename} [Course: ${chunk.course} | Semester: ${chunk.semester} | Section: ${chunk.section} (#${idx + 1})]`,
                content: chunk.text,
              }));
            }
          } catch (pineconeErr) {
            console.error('Pinecone search error in admin chat, using uploaded docs:', pineconeErr);
          }
        }

        const systemInstruction = buildAdminSystemInstruction(
          aiSourceDocs,
          customPrompt
        );

        const historyTurns = rawHistory
          .filter(
            (item: unknown): item is { role: 'user' | 'assistant'; content: string } =>
              Boolean(item) &&
              typeof item === 'object' &&
              ((item as { role?: unknown }).role === 'user' ||
                (item as { role?: unknown }).role === 'assistant') &&
              typeof (item as { content?: unknown }).content === 'string' &&
              (item as { content: string }).content.trim().length > 0
          )
          .slice(-20)
          .map((item) =>
            item.role === 'assistant'
              ? {
                  type: 'model_output' as const,
                  content: [{ type: 'text' as const, text: item.content }],
                }
              : {
                  type: 'user_input' as const,
                  content: [{ type: 'text' as const, text: item.content }],
                }
          );

        const turns = [
          ...historyTurns,
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: messageText }],
          },
        ];

        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: turns,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });

        const replyText =
          interaction.output_text?.trim() ||
          'Sorry, this data is not available. It has not been uploaded.';

        res.json({ reply: replyText });
      } catch (err) {
        console.error('Admin Gemini API error:', err);
        const errStatus =
          typeof (err as { status?: unknown })?.status === 'number'
            ? (err as { status: number }).status
            : undefined;
        const rawMsg = err instanceof Error ? err.message : 'Gemini API request failed.';
        const status =
          errStatus === 429 ||
          rawMsg.includes('429') ||
          rawMsg.includes('RESOURCE_EXHAUSTED') ||
          rawMsg.toLowerCase().includes('rate limit')
            ? 429
            : errStatus === 403 ||
              rawMsg.includes('API_KEY_INVALID') ||
              rawMsg.includes('PERMISSION_DENIED')
            ? 502
            : 500;
        res.status(status).json({
          error:
            status === 429
              ? 'Gemini API rate limit reached. Please wait a moment and try again.'
              : 'Unable to reach the Gemini service right now. Please check Settings > Secrets if the issue persists.',
        });
      }
    }
  );

  // --- Vite / Static Serving ---

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusGenie server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CampusGenie server:', err);
  process.exit(1);
});
