import mongoose, { Schema } from 'mongoose';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AccountStatus,
  AdminProfile,
  ChatMessage,
  ContactMessage,
  ContactMessageStatus,
  Conversation,
  CourseOption,
  ManagedContact,
  StudentProfile,
  UploadedFileSummary,
  VerificationStatus,
} from '../src/utils/chat.ts';
import { DEFAULT_CUSTOM_SYSTEM_PROMPT, type UploadedDoc } from '../src/utils/geminiPrompt.ts';

export interface StoredUser {
  id: string;
  firstName: string;
  lastName: string;
  registerNumber: string;
  email: string;
  password: string; // scrypt salt:hash
  dateOfBirth: string;
  course: CourseOption;
  semester: string;
  role: 'student';
  verificationStatus: VerificationStatus;
  status: AccountStatus;
  lastLoginAt: number | null;
  createdAt: number;
}

export interface StoredAdmin {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string; // scrypt salt:hash
  role: 'admin';
  lastLoginAt: number | null;
  createdAt: number;
}

export interface StoredConversation extends Conversation {
  userId: string;
  deletedByStudent?: boolean;
  deletedAt?: number | null;
}

export interface StoredFileRecord extends UploadedFileSummary {
  storedName: string;
  content?: string;
}

interface StoreData {
  adminPasscodeHash: string | null;
  aiSystemPrompt: string | null;
  admins: StoredAdmin[];
  users: StoredUser[];
  conversations: StoredConversation[];
  files: StoredFileRecord[];
  contactMessages: ContactMessage[];
  managedContacts: ManagedContact[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

let isMongoConnected = false;
let mongoInitPromise: Promise<void> | null = null;

export function isMongoDbConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

// Mongoose Schemas & Models
const userSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  registerNumber: { type: String, required: true, unique: true, index: true },
  email: { type: String, required: true, unique: true, index: true },
  password: { type: String, required: true },
  dateOfBirth: { type: String, required: true },
  course: { type: String, required: true },
  semester: { type: String, required: true },
  role: { type: String, default: 'student' },
  verificationStatus: { type: String, default: 'pending' },
  status: { type: String, default: 'active' },
  lastLoginAt: { type: Number, default: null },
  createdAt: { type: Number, default: Date.now },
});

const adminSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  password: { type: String, required: true },
  role: { type: String, default: 'admin' },
  lastLoginAt: { type: Number, default: null },
  createdAt: { type: Number, default: Date.now },
});

const conversationSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  title: { type: String, required: true },
  updatedAt: { type: Number, default: Date.now, index: true },
  messages: { type: Array, default: [] },
  deletedByStudent: { type: Boolean, default: false },
  deletedAt: { type: Number, default: null },
});

const fileRecordSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  originalName: { type: String, required: true },
  storedName: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedAt: { type: Number, default: Date.now },
  lineCount: { type: Number, required: true },
  course: { type: String },
  content: { type: String },
});

const contactMessageSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  studentId: { type: String, required: true, index: true },
  studentName: { type: String, required: true },
  registerNumber: { type: String, required: true },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  createdAt: { type: Number, default: Date.now, index: true },
  status: { type: String, default: 'new' },
  seenByAdmin: { type: Boolean, default: false },
  replySubject: { type: String },
  replyMessage: { type: String },
  repliedAt: { type: Number, default: null },
  replyReadByStudent: { type: Boolean, default: true },
});

const managedContactSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  roleOrEvent: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  isPublic: { type: Boolean, default: false },
  createdAt: { type: Number, default: Date.now },
});

const settingsSchema = new Schema({
  _id: { type: String, required: true },
  adminPasscodeHash: { type: String },
  prompt: { type: String },
});

const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
const AdminModel = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
const ConversationModel = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
const FileRecordModel = mongoose.models.FileRecord || mongoose.model('FileRecord', fileRecordSchema);
const ContactMessageModel = mongoose.models.ContactMessage || mongoose.model('ContactMessage', contactMessageSchema);
const ManagedContactModel = mongoose.models.ManagedContact || mongoose.model('ManagedContact', managedContactSchema);
const SettingsModel = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);

function hasValidMongoUri(): boolean {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return false;
  if (uri.startsWith('MY_') || uri === '' || uri.length < 10) return false;
  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) return false;
  return true;
}

async function initMongo(forceRetry = false) {
  if (!hasValidMongoUri()) return;

  if (mongoose.connection.readyState === 1) {
    isMongoConnected = true;
    return;
  }

  if (forceRetry || mongoose.connection.readyState === 0) {
    mongoInitPromise = null;
  }

  if (mongoInitPromise) return mongoInitPromise;

  mongoInitPromise = (async () => {
    const uri = process.env.MONGODB_URI!.trim();
    try {
      if (mongoose.connection.readyState === 1) {
        isMongoConnected = true;
        console.log('MongoDB connected');
        return;
      }
      await mongoose.connect(uri);
      isMongoConnected = true;
      console.log('MongoDB connected');
    } catch (err) {
      isMongoConnected = false;
      mongoInitPromise = null;
      console.error('MongoDB connection error:', err instanceof Error ? err.message : err);
      throw err;
    }
  })();

  return mongoInitPromise;
}

// Attempt initial connection on module load if configured
if (hasValidMongoUri()) {
  initMongo().catch(() => {});
}

export interface MongoTestResult {
  success: boolean;
  databaseName?: string;
  testedAt: string;
  reason?: string;
  details?: {
    ping: boolean;
    write: boolean;
    read: boolean;
    delete: boolean;
  };
}

export async function testMongoConnection(): Promise<MongoTestResult> {
  const testedAt = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  if (!hasValidMongoUri()) {
    return {
      success: false,
      testedAt,
      reason: 'App is running in local fallback mode. MONGODB_URI secret is not configured with a valid mongodb:// or mongodb+srv:// connection string.',
    };
  }

  try {
    if (mongoose.connection.readyState !== 1) {
      await initMongo(true);
    }
  } catch (err) {
    const rawReason = err instanceof Error ? err.message : String(err);
    const sanitizedReason = rawReason
      .replace(/mongodb(\+srv)?:\/\/[^\s@]+@[^\s/]+/gi, 'mongodb://[REDACTED]')
      .replace(/password=[^\s&]+/gi, 'password=[REDACTED]');
    return {
      success: false,
      testedAt,
      reason: `Could not connect to MongoDB Atlas: ${sanitizedReason}`,
    };
  }

  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return {
      success: false,
      testedAt,
      reason: `Mongoose connection is not ready (connection state: ${mongoose.connection.readyState}).`,
    };
  }

  const details = {
    ping: false,
    write: false,
    read: false,
    delete: false,
  };

  try {
    // 1. Ping the database
    await mongoose.connection.db.command({ ping: 1 });
    details.ping = true;

    // 2. Write one temporary test record, read it back, then delete it
    const testColl = mongoose.connection.collection('_campusgenie_db_tests');
    const testId = `test-${crypto.randomUUID()}`;
    const timestamp = Date.now();

    // Write
    await testColl.insertOne({
      testId,
      timestamp,
      createdAt: new Date(),
      purpose: 'connection-test',
    });
    details.write = true;

    // Read back
    const readDoc = await testColl.findOne({ testId });
    if (!readDoc || readDoc.testId !== testId) {
      throw new Error('Verification read failed: written test record was not returned.');
    }
    details.read = true;

    // Delete
    await testColl.deleteOne({ testId });
    details.delete = true;

    const dbName = mongoose.connection.name || mongoose.connection.db.databaseName || 'Atlas Cluster';

    return {
      success: true,
      databaseName: dbName,
      testedAt,
      details,
    };
  } catch (err) {
    try {
      if (details.write && !details.delete && mongoose.connection.db) {
        await mongoose.connection.collection('_campusgenie_db_tests').deleteMany({ purpose: 'connection-test' });
      }
    } catch {
      // Ignore cleanup error
    }

    const rawReason = err instanceof Error ? err.message : String(err);
    const sanitizedReason = rawReason
      .replace(/mongodb(\+srv)?:\/\/[^\s@]+@[^\s/]+/gi, 'mongodb://[REDACTED]')
      .replace(/password=[^\s&]+/gi, 'password=[REDACTED]');

    return {
      success: false,
      testedAt,
      reason: sanitizedReason,
      details,
    };
  }
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function readStore(): StoreData {
  ensureDirs();
  if (!fs.existsSync(STORE_PATH)) {
    const empty: StoreData = {
      adminPasscodeHash: null,
      aiSystemPrompt: null,
      admins: [],
      users: [],
      conversations: [],
      files: [],
      contactMessages: [],
      managedContacts: [],
    };
    writeStore(empty);
    return empty;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      adminPasscodeHash:
        typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      aiSystemPrompt:
        typeof parsed.aiSystemPrompt === 'string' ? parsed.aiSystemPrompt : null,
      admins: Array.isArray(parsed.admins) ? parsed.admins : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      contactMessages: Array.isArray(parsed.contactMessages)
        ? parsed.contactMessages
        : [],
      managedContacts: Array.isArray(parsed.managedContacts)
        ? parsed.managedContacts
        : [],
    };
  } catch {
    return {
      adminPasscodeHash: null,
      aiSystemPrompt: null,
      admins: [],
      users: [],
      conversations: [],
      files: [],
      contactMessages: [],
      managedContacts: [],
    };
  }
}

function writeStore(data: StoreData) {
  ensureDirs();
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function resolveUploadPath(storedName: string): string {
  if (!/^file-[a-f0-9-]+\.txt$/i.test(storedName)) {
    throw new Error('Invalid stored file name');
  }
  const resolved = path.resolve(UPLOADS_DIR, storedName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Path traversal denied');
  }
  return resolved;
}

function normalizeUserRecord(user: StoredUser): StoredUser {
  return {
    ...user,
    verificationStatus: user.verificationStatus === 'verified' ? 'verified' : 'pending',
    status: user.status === 'blocked' ? 'blocked' : 'active',
    lastLoginAt: typeof user.lastLoginAt === 'number' ? user.lastLoginAt : null,
  };
}

export function normalizeRegisterNumber(reg: string): string {
  return reg.trim().toUpperCase();
}

export function toPublicStudent(user: StoredUser): StudentProfile {
  const normalized = normalizeUserRecord(user);
  return {
    id: normalized.id,
    firstName: normalized.firstName,
    lastName: normalized.lastName,
    registerNumber: normalized.registerNumber,
    email: normalized.email,
    dateOfBirth: normalized.dateOfBirth,
    course: normalized.course,
    semester: normalized.semester,
    role: 'student',
    verificationStatus: normalized.verificationStatus,
    status: normalized.status,
    lastLoginAt: normalized.lastLoginAt,
    createdAt: normalized.createdAt,
  };
}

export function toPublicAdmin(admin: StoredAdmin): AdminProfile {
  return {
    id: admin.id,
    firstName: admin.firstName,
    lastName: admin.lastName,
    email: admin.email,
    role: 'admin',
    lastLoginAt: typeof admin.lastLoginAt === 'number' ? admin.lastLoginAt : null,
    createdAt: admin.createdAt,
  };
}

export async function getAdminPasscodeHash(): Promise<string | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await SettingsModel.findById('admin').lean();
      const hash = (doc as any)?.adminPasscodeHash;
      if (typeof hash === 'string') return hash;
    } catch {
      // Fallback to local store silently when mongo unavailable
    }
  }
  return readStore().adminPasscodeHash;
}

export async function claimAdminPasscodeHash(hash: string): Promise<boolean> {
  const now = Date.now();
  const primaryAdmin: StoredAdmin = {
    id: 'admin-primary',
    firstName: 'Primary',
    lastName: 'Admin',
    email: 'admin@campusgenie.local',
    password: hash,
    role: 'admin',
    lastLoginAt: now,
    createdAt: now,
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const existing = await SettingsModel.findById('admin').lean();
      if ((existing as any)?.adminPasscodeHash) return false;

      await SettingsModel.findByIdAndUpdate(
        'admin',
        { $setOnInsert: { adminPasscodeHash: hash } },
        { upsert: true }
      );

      const adminCount = await AdminModel.countDocuments();
      if (adminCount === 0) {
        await AdminModel.create(primaryAdmin);
      }
      return true;
    } catch (err) {
      console.error('MongoDB claimAdminPasscodeHash error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  if (store.adminPasscodeHash) return false;
  store.adminPasscodeHash = hash;
  if (store.admins.length === 0) {
    store.admins.push(primaryAdmin);
  }
  writeStore(store);
  return true;
}

export async function listAllAdmins(): Promise<StoredAdmin[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const existing = await AdminModel.find({}).sort({ createdAt: 1 }).lean();
      if (existing.length > 0) {
        return existing.map((a: any) => ({
          id: a.id,
          firstName: a.firstName,
          lastName: a.lastName,
          email: a.email,
          password: a.password,
          role: 'admin',
          lastLoginAt: a.lastLoginAt ?? null,
          createdAt: a.createdAt,
        }));
      }

      const legacyHash = await getAdminPasscodeHash();
      if (legacyHash) {
        const primary: StoredAdmin = {
          id: 'admin-primary',
          firstName: 'Primary',
          lastName: 'Admin',
          email: 'admin@campusgenie.local',
          password: legacyHash,
          role: 'admin',
          lastLoginAt: null,
          createdAt: Date.now(),
        };
        await AdminModel.create(primary);
        return [primary];
      }
      return [];
    } catch {
      // Fallback to local store silently when mongo unavailable
    }
  }

  const store = readStore();
  if (store.admins.length === 0 && store.adminPasscodeHash) {
    store.admins.push({
      id: 'admin-primary',
      firstName: 'Primary',
      lastName: 'Admin',
      email: 'admin@campusgenie.local',
      password: store.adminPasscodeHash,
      role: 'admin',
      lastLoginAt: null,
      createdAt: Date.now(),
    });
    writeStore(store);
  }
  return [...store.admins].sort((a, b) => a.createdAt - b.createdAt);
}

export async function findAdminById(id: string): Promise<StoredAdmin | undefined> {
  const admins = await listAllAdmins();
  return admins.find((a) => a.id === id);
}

export async function findAdminByEmail(email: string): Promise<StoredAdmin | undefined> {
  const normalized = email.trim().toLowerCase();
  const admins = await listAllAdmins();
  return admins.find((a) => a.email === normalized);
}

export async function createAdminUser(params: {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
}): Promise<StoredAdmin> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existingAdmins = await listAllAdmins();
  if (existingAdmins.some((a) => a.email === normalizedEmail)) {
    throw new Error('An admin account with this email already exists.');
  }

  const entry: StoredAdmin = {
    id: `adm-${crypto.randomUUID()}`,
    firstName: params.firstName.trim(),
    lastName: params.lastName.trim(),
    email: normalizedEmail,
    password: params.passwordHash,
    role: 'admin',
    lastLoginAt: null,
    createdAt: Date.now(),
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await AdminModel.create(entry);
      return entry;
    } catch (err) {
      console.error('MongoDB createAdminUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.admins.push(entry);
  writeStore(store);
  return entry;
}

export async function updateAdminUser(
  adminId: string,
  updates: {
    firstName?: string;
    lastName?: string;
    email?: string;
    passwordHash?: string;
  }
): Promise<StoredAdmin | null> {
  const admins = await listAllAdmins();
  const target = admins.find((a) => a.id === adminId);
  if (!target) return null;

  const setFields: Partial<StoredAdmin> = {};
  if (typeof updates.firstName === 'string' && updates.firstName.trim()) {
    setFields.firstName = updates.firstName.trim();
  }
  if (typeof updates.lastName === 'string' && updates.lastName.trim()) {
    setFields.lastName = updates.lastName.trim();
  }
  if (typeof updates.email === 'string' && updates.email.trim()) {
    const normalizedEmail = updates.email.trim().toLowerCase();
    if (
      normalizedEmail !== target.email &&
      admins.some((a) => a.id !== adminId && a.email === normalizedEmail)
    ) {
      throw new Error('An admin account with this email already exists.');
    }
    setFields.email = normalizedEmail;
  }
  if (typeof updates.passwordHash === 'string' && updates.passwordHash) {
    setFields.password = updates.passwordHash;
  }

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await AdminModel.findOneAndUpdate(
        { id: adminId },
        { $set: setFields },
        { returnDocument: 'after' }
      ).lean();

      if (adminId === 'admin-primary' && setFields.password) {
        await SettingsModel.findByIdAndUpdate(
          'admin',
          { $set: { adminPasscodeHash: setFields.password } },
          { upsert: true }
        );
      }
      return updated
        ? {
            id: (updated as any).id,
            firstName: (updated as any).firstName,
            lastName: (updated as any).lastName,
            email: (updated as any).email,
            password: (updated as any).password,
            role: 'admin',
            lastLoginAt: (updated as any).lastLoginAt ?? null,
            createdAt: (updated as any).createdAt,
          }
        : null;
    } catch (err) {
      console.error('MongoDB updateAdminUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.admins.findIndex((a) => a.id === adminId);
  if (idx === -1) return null;
  store.admins[idx] = { ...store.admins[idx], ...setFields };
  if (adminId === 'admin-primary' && setFields.password) {
    store.adminPasscodeHash = setFields.password;
  }
  writeStore(store);
  return store.admins[idx];
}

export async function updateAdminLastLogin(adminId: string): Promise<void> {
  const now = Date.now();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await AdminModel.updateOne({ id: adminId }, { $set: { lastLoginAt: now } });
      return;
    } catch (err) {
      console.error('MongoDB updateAdminLastLogin error:', err instanceof Error ? err.message : err);
    }
  }
  const store = readStore();
  const idx = store.admins.findIndex((a) => a.id === adminId);
  if (idx !== -1) {
    store.admins[idx] = { ...store.admins[idx], lastLoginAt: now };
    writeStore(store);
  }
}

export async function deleteAdminUser(
  adminId: string
): Promise<{ deleted: boolean; reason?: 'not_found' | 'last_admin' }> {
  const admins = await listAllAdmins();
  if (!admins.some((a) => a.id === adminId)) {
    return { deleted: false, reason: 'not_found' };
  }
  if (admins.length <= 1) {
    return { deleted: false, reason: 'last_admin' };
  }

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await AdminModel.deleteOne({ id: adminId });
      return res.deletedCount && res.deletedCount > 0 ? { deleted: true } : { deleted: false, reason: 'not_found' };
    } catch (err) {
      console.error('MongoDB deleteAdminUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.admins = store.admins.filter((a) => a.id !== adminId);
  writeStore(store);
  return { deleted: true };
}

// --- AI System Prompt Settings ---

export async function getAiSystemPrompt(): Promise<string> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await SettingsModel.findById('aiSystemPrompt').lean();
      const prompt = (doc as any)?.prompt;
      if (typeof prompt === 'string' && prompt.trim().length > 0) {
        return prompt;
      }
      return DEFAULT_CUSTOM_SYSTEM_PROMPT;
    } catch (err) {
      console.error('MongoDB getAiSystemPrompt error:', err instanceof Error ? err.message : err);
    }
  }

  const saved = readStore().aiSystemPrompt;
  return saved && saved.trim().length > 0 ? saved : DEFAULT_CUSTOM_SYSTEM_PROMPT;
}

export async function saveAiSystemPrompt(prompt: string): Promise<string> {
  const trimmed = prompt.trim();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await SettingsModel.findByIdAndUpdate(
        'aiSystemPrompt',
        { $set: { prompt: trimmed } },
        { upsert: true }
      );
      return trimmed;
    } catch (err) {
      console.error('MongoDB saveAiSystemPrompt error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.aiSystemPrompt = trimmed;
  writeStore(store);
  return trimmed;
}

// --- Users ---

export async function findUserByRegisterNumber(
  registerNumber: string
): Promise<StoredUser | undefined> {
  const normalized = normalizeRegisterNumber(registerNumber);
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await UserModel.findOne({ registerNumber: normalized }).lean();
      return doc ? normalizeUserRecord(doc as any) : undefined;
    } catch (err) {
      console.error('MongoDB findUserByRegisterNumber error:', err instanceof Error ? err.message : err);
    }
  }
  const found = readStore().users.find((u) => u.registerNumber === normalized);
  return found ? normalizeUserRecord(found) : undefined;
}

export async function findUserByEmail(
  email: string
): Promise<StoredUser | undefined> {
  const normalized = email.trim().toLowerCase();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await UserModel.findOne({ email: normalized }).lean();
      return doc ? normalizeUserRecord(doc as any) : undefined;
    } catch (err) {
      console.error('MongoDB findUserByEmail error:', err instanceof Error ? err.message : err);
    }
  }
  const found = readStore().users.find((u) => u.email === normalized);
  return found ? normalizeUserRecord(found) : undefined;
}

export async function findUserById(id: string): Promise<StoredUser | undefined> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await UserModel.findOne({ id }).lean();
      return doc ? normalizeUserRecord(doc as any) : undefined;
    } catch (err) {
      console.error('MongoDB findUserById error:', err instanceof Error ? err.message : err);
    }
  }
  const found = readStore().users.find((u) => u.id === id);
  return found ? normalizeUserRecord(found) : undefined;
}

export async function listAllUsers(): Promise<StoredUser[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await UserModel.find({}).sort({ createdAt: -1 }).lean();
      return docs.map((d: any) => normalizeUserRecord({
        id: d.id,
        firstName: d.firstName,
        lastName: d.lastName,
        registerNumber: d.registerNumber,
        email: d.email,
        password: d.password,
        dateOfBirth: d.dateOfBirth,
        course: d.course,
        semester: d.semester,
        role: 'student',
        verificationStatus: d.verificationStatus,
        status: d.status,
        lastLoginAt: d.lastLoginAt ?? null,
        createdAt: d.createdAt,
      }));
    } catch (err) {
      console.error('MongoDB listAllUsers error:', err instanceof Error ? err.message : err);
    }
  }
  return [...readStore().users]
    .map(normalizeUserRecord)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function createUser(params: {
  firstName: string;
  lastName: string;
  registerNumber: string;
  email: string;
  passwordHash: string;
  dateOfBirth: string;
  course: CourseOption;
  semester: string;
}): Promise<StoredUser> {
  const normalizedReg = normalizeRegisterNumber(params.registerNumber);
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = Date.now();

  const user: StoredUser = {
    id: `stu-${crypto.randomUUID()}`,
    firstName: params.firstName.trim(),
    lastName: params.lastName.trim(),
    registerNumber: normalizedReg,
    email: normalizedEmail,
    password: params.passwordHash,
    dateOfBirth: params.dateOfBirth.trim(),
    course: params.course,
    semester: params.semester.trim(),
    role: 'student',
    verificationStatus: 'pending',
    status: 'active',
    lastLoginAt: now,
    createdAt: now,
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const existingReg = await UserModel.findOne({ registerNumber: normalizedReg }).lean();
      if (existingReg) {
        throw new Error('A student with this Register Number already exists.');
      }
      const existingEmail = await UserModel.findOne({ email: normalizedEmail }).lean();
      if (existingEmail) {
        throw new Error('A student account with this email already exists.');
      }
      await UserModel.create(user);
      return user;
    } catch (err) {
      if (err instanceof Error && err.message.includes('already exists')) {
        throw err;
      }
      console.error('MongoDB createUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  if (store.users.some((u) => u.registerNumber === normalizedReg)) {
    throw new Error('A student with this Register Number already exists.');
  }
  if (store.users.some((u) => u.email === normalizedEmail)) {
    throw new Error('A student account with this email already exists.');
  }

  store.users.push(user);
  writeStore(store);
  return user;
}

export async function updateUserLastLogin(
  userId: string
): Promise<StoredUser | null> {
  const now = Date.now();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await UserModel.findOneAndUpdate(
        { id: userId },
        { $set: { lastLoginAt: now } },
        { returnDocument: 'after' }
      ).lean();
      return res ? normalizeUserRecord(res as any) : null;
    } catch (err) {
      console.error('MongoDB updateUserLastLogin error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  store.users[idx] = { ...normalizeUserRecord(store.users[idx]), lastLoginAt: now };
  writeStore(store);
  return store.users[idx];
}

export async function updateUserProfile(
  userId: string,
  updates: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    course: CourseOption;
    semester: string;
  }
): Promise<StoredUser | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const result = await UserModel.findOneAndUpdate(
        { id: userId },
        {
          $set: {
            firstName: updates.firstName.trim(),
            lastName: updates.lastName.trim(),
            dateOfBirth: updates.dateOfBirth.trim(),
            course: updates.course,
            semester: updates.semester.trim(),
          },
        },
        { returnDocument: 'after' }
      ).lean();
      return result ? normalizeUserRecord(result as any) : null;
    } catch (err) {
      console.error('MongoDB updateUserProfile error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;

  store.users[idx] = {
    ...normalizeUserRecord(store.users[idx]),
    firstName: updates.firstName.trim(),
    lastName: updates.lastName.trim(),
    dateOfBirth: updates.dateOfBirth.trim(),
    course: updates.course,
    semester: updates.semester.trim(),
  };
  writeStore(store);
  return store.users[idx];
}

export async function adminUpdateUser(
  userId: string,
  updates: {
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
  }
): Promise<StoredUser | null> {
  const target = await findUserById(userId);
  if (!target) return null;

  const setFields: Partial<StoredUser> = {};
  if (typeof updates.firstName === 'string' && updates.firstName.trim()) {
    setFields.firstName = updates.firstName.trim();
  }
  if (typeof updates.lastName === 'string' && updates.lastName.trim()) {
    setFields.lastName = updates.lastName.trim();
  }
  if (typeof updates.registerNumber === 'string' && updates.registerNumber.trim()) {
    const nextReg = normalizeRegisterNumber(updates.registerNumber);
    if (nextReg !== target.registerNumber) {
      const conflict = await findUserByRegisterNumber(nextReg);
      if (conflict && conflict.id !== userId) {
        throw new Error('A student with this Register Number already exists.');
      }
      setFields.registerNumber = nextReg;
    }
  }
  if (typeof updates.email === 'string' && updates.email.trim()) {
    const nextEmail = updates.email.trim().toLowerCase();
    if (nextEmail !== target.email) {
      const conflict = await findUserByEmail(nextEmail);
      if (conflict && conflict.id !== userId) {
        throw new Error('A student account with this email already exists.');
      }
      setFields.email = nextEmail;
    }
  }
  if (typeof updates.dateOfBirth === 'string' && updates.dateOfBirth.trim()) {
    setFields.dateOfBirth = updates.dateOfBirth.trim();
  }
  if (updates.course) {
    setFields.course = updates.course;
  }
  if (typeof updates.semester === 'string' && updates.semester.trim()) {
    setFields.semester = updates.semester.trim();
  }
  if (typeof updates.passwordHash === 'string' && updates.passwordHash) {
    setFields.password = updates.passwordHash;
  }
  if (
    updates.verificationStatus === 'pending' ||
    updates.verificationStatus === 'verified'
  ) {
    setFields.verificationStatus = updates.verificationStatus;
  }
  if (updates.status === 'active' || updates.status === 'blocked') {
    setFields.status = updates.status;
  }

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await UserModel.findOneAndUpdate(
        { id: userId },
        { $set: setFields },
        { returnDocument: 'after' }
      ).lean();
      return updated ? normalizeUserRecord(updated as any) : null;
    } catch (err) {
      console.error('MongoDB adminUpdateUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;

  store.users[idx] = {
    ...normalizeUserRecord(store.users[idx]),
    ...setFields,
  };
  writeStore(store);
  return store.users[idx];
}

export async function adminDeleteUser(userId: string): Promise<boolean> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await UserModel.deleteOne({ id: userId });
      if (!res.deletedCount || res.deletedCount === 0) return false;
      await ConversationModel.deleteMany({ userId });
      await ContactMessageModel.deleteMany({ studentId: userId });
      return true;
    } catch (err) {
      console.error('MongoDB adminDeleteUser error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const before = store.users.length;
  store.users = store.users.filter((u) => u.id !== userId);
  if (store.users.length === before) return false;
  store.conversations = store.conversations.filter((c) => c.userId !== userId);
  store.contactMessages = store.contactMessages.filter((m) => m.studentId !== userId);
  writeStore(store);
  return true;
}

// --- Conversations (Soft Delete for Admin Review) ---

export async function listUserConversations(userId: string): Promise<Conversation[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await ConversationModel.find({ userId, deletedByStudent: { $ne: true } })
        .sort({ updatedAt: -1 })
        .lean();
      return docs.map((rest: any) => ({
        id: rest.id,
        title: rest.title,
        updatedAt: rest.updatedAt,
        messages: rest.messages || [],
      }));
    } catch (err) {
      console.error('MongoDB listUserConversations error:', err instanceof Error ? err.message : err);
    }
  }

  return readStore()
    .conversations.filter((c) => c.userId === userId && !c.deletedByStudent)
    .map(({ userId: _uid, deletedByStudent: _del, deletedAt: _da, ...rest }) => rest)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function listUserConversationsForAdmin(
  userId: string
): Promise<Conversation[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await ConversationModel.find({ userId })
        .sort({ updatedAt: -1 })
        .lean();
      return docs.map((rest: any) => ({
        id: rest.id,
        title: rest.title,
        updatedAt: rest.updatedAt,
        messages: rest.messages || [],
        deletedByStudent: Boolean(rest.deletedByStudent),
        deletedAt: typeof rest.deletedAt === 'number' ? rest.deletedAt : null,
      }));
    } catch (err) {
      console.error('MongoDB listUserConversationsForAdmin error:', err instanceof Error ? err.message : err);
    }
  }

  return readStore()
    .conversations.filter((c) => c.userId === userId)
    .map((rest) => ({
      id: rest.id,
      title: rest.title,
      updatedAt: rest.updatedAt,
      messages: rest.messages,
      deletedByStudent: Boolean(rest.deletedByStudent),
      deletedAt: typeof rest.deletedAt === 'number' ? rest.deletedAt : null,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getUserConversation(
  userId: string,
  convId: string
): Promise<Conversation | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc = await ConversationModel.findOne({
        id: convId,
        userId,
        deletedByStudent: { $ne: true },
      }).lean();
      if (!doc) return null;
      return {
        id: (doc as any).id,
        title: (doc as any).title,
        updatedAt: (doc as any).updatedAt,
        messages: (doc as any).messages || [],
      };
    } catch (err) {
      console.error('MongoDB getUserConversation error:', err instanceof Error ? err.message : err);
    }
  }

  const found = readStore().conversations.find(
    (c) => c.id === convId && c.userId === userId && !c.deletedByStudent
  );
  if (!found) return null;
  const { userId: _uid, deletedByStudent: _del, deletedAt: _da, ...rest } = found;
  return rest;
}

export async function createConversation(
  userId: string,
  title: string
): Promise<Conversation> {
  const conv: StoredConversation = {
    id: `conv-${crypto.randomUUID()}`,
    userId,
    title: title.trim() || 'New chat',
    updatedAt: Date.now(),
    messages: [],
    deletedByStudent: false,
    deletedAt: null,
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await ConversationModel.create(conv);
      return {
        id: conv.id,
        title: conv.title,
        updatedAt: conv.updatedAt,
        messages: conv.messages,
      };
    } catch (err) {
      console.error('MongoDB createConversation error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.conversations.unshift(conv);
  writeStore(store);
  return {
    id: conv.id,
    title: conv.title,
    updatedAt: conv.updatedAt,
    messages: conv.messages,
  };
}

export async function saveConversationTurn(params: {
  userId: string;
  conversationId: string;
  titleIfNew?: string;
  messages: ChatMessage[];
}): Promise<Conversation | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const existing = await ConversationModel.findOne({
        id: params.conversationId,
        userId: params.userId,
        deletedByStudent: { $ne: true },
      }).lean();
      if (!existing) return null;

      const nextTitle =
        (existing as any).messages.length === 0 && params.titleIfNew
          ? params.titleIfNew
          : (existing as any).title;
      const updatedAt = Date.now();

      await ConversationModel.updateOne(
        { id: params.conversationId, userId: params.userId },
        { $set: { title: nextTitle, updatedAt, messages: params.messages } }
      );
      return {
        id: (existing as any).id,
        title: nextTitle,
        updatedAt,
        messages: params.messages,
      };
    } catch (err) {
      console.error('MongoDB saveConversationTurn error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.conversations.findIndex(
    (c) =>
      c.id === params.conversationId &&
      c.userId === params.userId &&
      !c.deletedByStudent
  );
  if (idx === -1) return null;

  const existing = store.conversations[idx];
  store.conversations[idx] = {
    ...existing,
    title:
      existing.messages.length === 0 && params.titleIfNew
        ? params.titleIfNew
        : existing.title,
    updatedAt: Date.now(),
    messages: params.messages,
  };
  writeStore(store);
  const { userId: _uid, deletedByStudent: _del, deletedAt: _da, ...rest } =
    store.conversations[idx];
  return rest;
}

export async function renameConversation(
  userId: string,
  convId: string,
  title: string
): Promise<Conversation | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await ConversationModel.findOneAndUpdate(
        { id: convId, userId, deletedByStudent: { $ne: true } },
        { $set: { title: title.trim() } },
        { returnDocument: 'after' }
      ).lean();
      if (!updated) return null;
      return {
        id: (updated as any).id,
        title: (updated as any).title,
        updatedAt: (updated as any).updatedAt,
        messages: (updated as any).messages || [],
      };
    } catch (err) {
      console.error('MongoDB renameConversation error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.conversations.findIndex(
    (c) => c.id === convId && c.userId === userId && !c.deletedByStudent
  );
  if (idx === -1) return null;

  store.conversations[idx] = {
    ...store.conversations[idx],
    title: title.trim(),
  };
  writeStore(store);
  const { userId: _uid, deletedByStudent: _del, deletedAt: _da, ...rest } =
    store.conversations[idx];
  return rest;
}

export async function deleteConversation(
  userId: string,
  convId: string
): Promise<boolean> {
  const now = Date.now();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await ConversationModel.updateOne(
        { id: convId, userId, deletedByStudent: { $ne: true } },
        { $set: { deletedByStudent: true, deletedAt: now } }
      );
      return res.matchedCount > 0;
    } catch (err) {
      console.error('MongoDB deleteConversation error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.conversations.findIndex(
    (c) => c.id === convId && c.userId === userId && !c.deletedByStudent
  );
  if (idx === -1) return false;

  store.conversations[idx] = {
    ...store.conversations[idx],
    deletedByStudent: true,
    deletedAt: now,
  };
  writeStore(store);
  return true;
}

// --- Uploaded Files ---

export async function listUploadedFiles(): Promise<UploadedFileSummary[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await FileRecordModel.find({}).sort({ uploadedAt: -1 }).lean();
      return docs.map((d: any) => ({
        id: d.id,
        originalName: d.originalName,
        size: d.size,
        uploadedAt: d.uploadedAt,
        lineCount: d.lineCount,
        course: d.course,
      }));
    } catch (err) {
      console.error('MongoDB listUploadedFiles error:', err instanceof Error ? err.message : err);
    }
  }

  return readStore()
    .files.map(({ storedName: _s, content: _c, ...summary }) => summary)
    .sort((a, b) => b.uploadedAt - a.uploadedAt);
}

export async function saveUploadedFile(params: {
  originalName: string;
  content: string;
  course?: CourseOption;
  replaceFileId?: string;
}): Promise<UploadedFileSummary> {
  if (params.replaceFileId) {
    await deleteUploadedFile(params.replaceFileId);
  } else if (params.course) {
    const current = await listUploadedFiles();
    const existingForCourse = current.find((f) => f.course === params.course);
    if (existingForCourse) {
      await deleteUploadedFile(existingForCourse.id);
    }
  }

  const id = `file-${crypto.randomUUID()}`;
  const storedName = `${id}.txt`;
  const safeBaseName = path.basename(params.originalName).replace(/[^\w.\- ()]/g, '_');
  const finalName = safeBaseName.toLowerCase().endsWith('.txt')
    ? safeBaseName
    : `${safeBaseName}.txt`;
  const size = Buffer.byteLength(params.content, 'utf8');
  const lineCount = params.content.split(/\r?\n/).length;
  const uploadedAt = Date.now();

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const doc: StoredFileRecord = {
        id,
        originalName: finalName,
        storedName,
        size,
        uploadedAt,
        lineCount,
        course: params.course,
        content: params.content,
      };
      await FileRecordModel.create(doc);
      return {
        id,
        originalName: finalName,
        size,
        uploadedAt,
        lineCount,
        course: params.course,
      };
    } catch (err) {
      console.error('MongoDB saveUploadedFile error:', err instanceof Error ? err.message : err);
    }
  }

  ensureDirs();
  const store = readStore();
  const targetPath = resolveUploadPath(storedName);
  fs.writeFileSync(targetPath, params.content, 'utf8');

  const record: StoredFileRecord = {
    id,
    originalName: finalName,
    storedName,
    size,
    uploadedAt,
    lineCount,
    course: params.course,
  };

  store.files.unshift(record);
  writeStore(store);
  const { storedName: _s, ...summary } = record;
  return summary;
}

export async function deleteUploadedFile(fileId: string): Promise<boolean> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await FileRecordModel.deleteOne({ id: fileId });
      return Boolean(res.deletedCount && res.deletedCount > 0);
    } catch (err) {
      console.error('MongoDB deleteUploadedFile error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const record = store.files.find((f) => f.id === fileId);
  if (!record) return false;

  try {
    const filePath = resolveUploadPath(record.storedName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Continue removing metadata record cleanly
  }

  store.files = store.files.filter((f) => f.id !== fileId);
  writeStore(store);
  return true;
}

export async function readAllUploadedFileContents(): Promise<UploadedDoc[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await FileRecordModel.find({}).lean();
      return docs
        .filter((d: any) => typeof d.content === 'string')
        .map((d: any) => ({ filename: d.originalName, content: d.content }));
    } catch (err) {
      console.error('MongoDB readAllUploadedFileContents error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const docs: UploadedDoc[] = [];
  for (const record of store.files) {
    try {
      const filePath = resolveUploadPath(record.storedName);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        docs.push({ filename: record.originalName, content });
      }
    } catch {
      // Skip unreadable file safely
    }
  }
  return docs;
}

export interface StoredFileWithContent {
  id: string;
  originalName: string;
  content: string;
  course?: CourseOption;
}

export async function readAllUploadedFilesWithMeta(): Promise<StoredFileWithContent[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await FileRecordModel.find({}).lean();
      return docs
        .filter((d: any) => typeof d.content === 'string')
        .map((d: any) => ({
          id: d.id,
          originalName: d.originalName,
          content: d.content,
          course: d.course as CourseOption | undefined,
        }));
    } catch (err) {
      console.error('MongoDB readAllUploadedFilesWithMeta error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const list: StoredFileWithContent[] = [];
  for (const record of store.files) {
    try {
      const filePath = resolveUploadPath(record.storedName);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        list.push({
          id: record.id,
          originalName: record.originalName,
          content,
          course: record.course,
        });
      }
    } catch {
      // Skip unreadable file safely
    }
  }
  return list;
}

// --- Security Public Contacts ---

export async function listManagedContacts(): Promise<ManagedContact[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await ManagedContactModel.find({}).sort({ createdAt: -1 }).lean();
      return docs.map((d: any) => ({
        id: d.id,
        name: d.name,
        roleOrEvent: d.roleOrEvent,
        email: d.email,
        phone: d.phone,
        isPublic: Boolean(d.isPublic),
        createdAt: d.createdAt,
      }));
    } catch (err) {
      console.error('MongoDB listManagedContacts error:', err instanceof Error ? err.message : err);
    }
  }

  return [...readStore().managedContacts].sort((a, b) => b.createdAt - a.createdAt);
}

export async function createManagedContact(params: {
  name: string;
  roleOrEvent: string;
  email: string;
  phone: string;
  isPublic: boolean;
}): Promise<ManagedContact> {
  const entry: ManagedContact = {
    id: `cnt-${crypto.randomUUID()}`,
    name: params.name.trim(),
    roleOrEvent: params.roleOrEvent.trim(),
    email: params.email.trim(),
    phone: params.phone.trim(),
    isPublic: Boolean(params.isPublic),
    createdAt: Date.now(),
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await ManagedContactModel.create(entry);
      return entry;
    } catch (err) {
      console.error('MongoDB createManagedContact error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.managedContacts.unshift(entry);
  writeStore(store);
  return entry;
}

export async function createManagedContactsBulk(
  items: Array<{
    name: string;
    roleOrEvent: string;
    email: string;
    phone: string;
    isPublic: boolean;
  }>
): Promise<ManagedContact[]> {
  if (items.length === 0) return [];
  const baseTime = Date.now();
  const entries: ManagedContact[] = items.map((item, idx) => ({
    id: `cnt-${crypto.randomUUID()}`,
    name: item.name.trim(),
    roleOrEvent: item.roleOrEvent.trim(),
    email: item.email.trim(),
    phone: item.phone.trim(),
    isPublic: Boolean(item.isPublic),
    createdAt: baseTime + idx,
  }));

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await ManagedContactModel.insertMany(entries);
      return entries;
    } catch (err) {
      console.error('MongoDB createManagedContactsBulk error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.managedContacts.unshift(...entries);
  writeStore(store);
  return entries;
}

export async function updateManagedContact(
  contactId: string,
  updates: {
    name?: string;
    roleOrEvent?: string;
    email?: string;
    phone?: string;
    isPublic?: boolean;
  }
): Promise<ManagedContact | null> {
  const setFields: Partial<ManagedContact> = {};
  if (typeof updates.name === 'string') setFields.name = updates.name.trim();
  if (typeof updates.roleOrEvent === 'string') {
    setFields.roleOrEvent = updates.roleOrEvent.trim();
  }
  if (typeof updates.email === 'string') setFields.email = updates.email.trim();
  if (typeof updates.phone === 'string') setFields.phone = updates.phone.trim();
  if (typeof updates.isPublic === 'boolean') setFields.isPublic = updates.isPublic;

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await ManagedContactModel.findOneAndUpdate(
        { id: contactId },
        { $set: setFields },
        { returnDocument: 'after' }
      ).lean();
      if (!updated) return null;
      return {
        id: (updated as any).id,
        name: (updated as any).name,
        roleOrEvent: (updated as any).roleOrEvent,
        email: (updated as any).email,
        phone: (updated as any).phone,
        isPublic: Boolean((updated as any).isPublic),
        createdAt: (updated as any).createdAt,
      };
    } catch (err) {
      console.error('MongoDB updateManagedContact error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.managedContacts.findIndex((c) => c.id === contactId);
  if (idx === -1) return null;

  store.managedContacts[idx] = {
    ...store.managedContacts[idx],
    ...setFields,
  };
  writeStore(store);
  return store.managedContacts[idx];
}

export async function deleteManagedContact(contactId: string): Promise<boolean> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const res = await ManagedContactModel.deleteOne({ id: contactId });
      return Boolean(res.deletedCount && res.deletedCount > 0);
    } catch (err) {
      console.error('MongoDB deleteManagedContact error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const before = store.managedContacts.length;
  store.managedContacts = store.managedContacts.filter((c) => c.id !== contactId);
  if (store.managedContacts.length === before) return false;
  writeStore(store);
  return true;
}

// --- Student Contact Admin & Admin Messages + Replies ---

function mapContactMessage(d: any): ContactMessage {
  return {
    id: d.id,
    studentId: d.studentId,
    studentName: d.studentName,
    registerNumber: d.registerNumber,
    subject: d.subject,
    message: d.message,
    createdAt: d.createdAt,
    status: d.status === 'pending' ? 'new' : d.status,
    seenByAdmin: Boolean(d.seenByAdmin),
    replySubject: d.replySubject,
    replyMessage: d.replyMessage,
    repliedAt: typeof d.repliedAt === 'number' ? d.repliedAt : null,
    replyReadByStudent:
      d.replyReadByStudent === undefined ? true : Boolean(d.replyReadByStudent),
  };
}

export async function createContactMessage(params: {
  studentId: string;
  studentName: string;
  registerNumber: string;
  subject: string;
  message: string;
}): Promise<ContactMessage> {
  const entry: ContactMessage = {
    id: `msg-${crypto.randomUUID()}`,
    studentId: params.studentId,
    studentName: params.studentName.trim(),
    registerNumber: params.registerNumber,
    subject: params.subject.trim(),
    message: params.message.trim(),
    createdAt: Date.now(),
    status: 'new',
    seenByAdmin: false,
    replyReadByStudent: true,
  };

  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await ContactMessageModel.create(entry);
      return entry;
    } catch (err) {
      console.error('MongoDB createContactMessage error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  store.contactMessages.unshift(entry);
  writeStore(store);
  return entry;
}

export async function listStudentContactMessages(
  studentId: string
): Promise<ContactMessage[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await ContactMessageModel.find({ studentId }).sort({ createdAt: -1 }).lean();
      return docs.map(mapContactMessage);
    } catch (err) {
      console.error('MongoDB listStudentContactMessages error:', err instanceof Error ? err.message : err);
    }
  }

  return readStore()
    .contactMessages.filter((m) => m.studentId === studentId)
    .map(mapContactMessage)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function listAllContactMessages(): Promise<ContactMessage[]> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const docs = await ContactMessageModel.find({}).sort({ createdAt: -1 }).lean();
      return docs.map(mapContactMessage);
    } catch (err) {
      console.error('MongoDB listAllContactMessages error:', err instanceof Error ? err.message : err);
    }
  }

  return [...readStore().contactMessages]
    .map(mapContactMessage)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function markAllContactMessagesSeenByAdmin(): Promise<void> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      await ContactMessageModel.updateMany({ seenByAdmin: { $ne: true } }, { $set: { seenByAdmin: true } });
      return;
    } catch (err) {
      console.error('MongoDB markAllContactMessagesSeenByAdmin error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  let changed = false;
  store.contactMessages = store.contactMessages.map((m) => {
    if (!m.seenByAdmin) {
      changed = true;
      return { ...m, seenByAdmin: true };
    }
    return m;
  });
  if (changed) {
    writeStore(store);
  }
}

export async function markContactMessageReplyReadByStudent(
  studentId: string,
  messageId: string
): Promise<ContactMessage | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await ContactMessageModel.findOneAndUpdate(
        { id: messageId, studentId },
        { $set: { replyReadByStudent: true } },
        { returnDocument: 'after' }
      ).lean();
      return updated ? mapContactMessage(updated) : null;
    } catch (err) {
      console.error('MongoDB markContactMessageReplyReadByStudent error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.contactMessages.findIndex(
    (m) => m.id === messageId && m.studentId === studentId
  );
  if (idx === -1) return null;

  store.contactMessages[idx] = {
    ...store.contactMessages[idx],
    replyReadByStudent: true,
  };
  writeStore(store);
  return mapContactMessage(store.contactMessages[idx]);
}

export async function replyToContactMessage(
  messageId: string,
  params: { replySubject: string; replyMessage: string }
): Promise<ContactMessage | null> {
  const now = Date.now();
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await ContactMessageModel.findOneAndUpdate(
        { id: messageId },
        {
          $set: {
            replySubject: params.replySubject.trim(),
            replyMessage: params.replyMessage.trim(),
            repliedAt: now,
            status: 'replied' as ContactMessageStatus,
            seenByAdmin: true,
            replyReadByStudent: false,
          },
        },
        { returnDocument: 'after' }
      ).lean();
      return updated ? mapContactMessage(updated) : null;
    } catch (err) {
      console.error('MongoDB replyToContactMessage error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.contactMessages.findIndex((m) => m.id === messageId);
  if (idx === -1) return null;

  store.contactMessages[idx] = {
    ...store.contactMessages[idx],
    replySubject: params.replySubject.trim(),
    replyMessage: params.replyMessage.trim(),
    repliedAt: now,
    status: 'replied',
    seenByAdmin: true,
    replyReadByStudent: false,
  };
  writeStore(store);
  return mapContactMessage(store.contactMessages[idx]);
}

export async function updateContactMessageStatus(
  messageId: string,
  status: ContactMessageStatus
): Promise<ContactMessage | null> {
  if (hasValidMongoUri()) {
    try {
      await initMongo();
      const updated = await ContactMessageModel.findOneAndUpdate(
        { id: messageId },
        { $set: { status, seenByAdmin: true } },
        { returnDocument: 'after' }
      ).lean();
      return updated ? mapContactMessage(updated) : null;
    } catch (err) {
      console.error('MongoDB updateContactMessageStatus error:', err instanceof Error ? err.message : err);
    }
  }

  const store = readStore();
  const idx = store.contactMessages.findIndex((m) => m.id === messageId);
  if (idx === -1) return null;

  store.contactMessages[idx] = {
    ...store.contactMessages[idx],
    status,
    seenByAdmin: true,
  };
  writeStore(store);
  return mapContactMessage(store.contactMessages[idx]);
}
