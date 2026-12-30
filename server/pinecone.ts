import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenAI } from '@google/genai';
import { sanitizeTextForStudentAI } from '../src/utils/security.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface PineconeChunk {
  id: string;
  fileId: string;
  filename: string;
  course: string;
  semester: string;
  section: string;
  text: string;
}

export interface PineconeSearchResult {
  id: string;
  score: number;
  fileId: string;
  filename: string;
  course: string;
  semester: string;
  section: string;
  text: string;
}

export interface PineconeTestResult {
  success: boolean;
  indexName?: string;
  totalRecordCount?: number;
  dimension?: number;
  testedAt: string;
  reason?: string;
}

export interface PineconeFixIndexResult {
  success: boolean;
  indexName?: string;
  dimension?: number;
  totalRecordCount?: number;
  ready?: boolean;
  recreated?: boolean;
  alreadyValid?: boolean;
  testedAt: string;
  message?: string;
  reason?: string;
}

export function hasPineconeConfig(): boolean {
  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const index = process.env.PINECONE_INDEX?.trim();
  return Boolean(
    apiKey &&
    apiKey.length > 5 &&
    !apiKey.startsWith('MY_') &&
    index &&
    index.length > 1 &&
    !index.startsWith('MY_')
  );
}

export function getPineconeClient(): Pinecone | null {
  const apiKey = process.env.PINECONE_API_KEY?.trim();
  if (!apiKey || apiKey.startsWith('MY_')) return null;
  try {
    return new Pinecone({ apiKey });
  } catch (err) {
    console.error('Failed to initialize Pinecone client:', sanitizePineconeError(err));
    return null;
  }
}

export function getPineconeIndex() {
  const client = getPineconeClient();
  const indexName = process.env.PINECONE_INDEX?.trim();
  if (!client || !indexName || indexName.startsWith('MY_')) return null;
  try {
    return client.index({ name: indexName });
  } catch (err) {
    console.error('Failed to get Pinecone index:', sanitizePineconeError(err));
    return null;
  }
}

export function sanitizePineconeError(err: unknown): string {
  let msg = err instanceof Error ? err.message : String(err);
  const secrets = [
    process.env.PINECONE_API_KEY?.trim(),
    process.env.GEMINI_API_KEY?.trim(),
  ].filter((s): s is string => Boolean(s && s.length > 4));
  for (const secret of secrets) {
    msg = msg.replaceAll(secret, '[REDACTED]');
  }
  msg = msg.replace(/api[-_]?key[:=]\s*['"]?[a-zA-Z0-9_\-.]+['"]?/gi, 'apiKey: [REDACTED]');
  msg = msg.replace(/bearer\s+[a-zA-Z0-9_\-.]+/gi, 'Bearer [REDACTED]');
  msg = msg.replace(/pcsk_[a-zA-Z0-9_\-]+/gi, '[REDACTED]');
  return msg;
}

/**
 * Remove private credentials, passwords, register numbers, DOB,
 * emails, and phone numbers before any text is stored in Pinecone.
 */
function sanitizeTextForPinecone(text: string): string {
  let clean = sanitizeTextForStudentAI(text, []);
  clean = clean.replace(
    /(?:password|passcode|secret|pin|token|api[-_\s]?key|aadhaar|ssn)\s*[:=-]\s*\S+/gi,
    '[REDACTED_CREDENTIAL]'
  );
  return clean;
}

/**
 * Split a course file into larger chunks by Course, Semester, and major Section
 * (keeping each section or semester together when under 7200 chars to reduce embedding requests).
 */
export function splitCourseContentBySections(params: {
  fileId: string;
  filename: string;
  content: string;
  defaultCourse?: string;
}): PineconeChunk[] {
  const sanitized = sanitizeTextForPinecone(params.content);
  const lines = sanitized.split(/\r?\n/);
  const chunks: PineconeChunk[] = [];

  const MAX_CHUNK_CHARS = 7200;
  const TARGET_SUBCHUNK_CHARS = 6500;

  let currentCourse = params.defaultCourse || detectCourseFromText(params.filename) || 'General';
  let currentSemester = 'All';
  let currentSection = 'General Overview';
  let currentBuffer: string[] = [];

  const pushChunk = (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 20) return;
    chunks.push({
      id: `${params.fileId}_c${chunks.length + 1}`,
      fileId: params.fileId,
      filename: params.filename,
      course: currentCourse,
      semester: currentSemester,
      section: currentSection,
      text: trimmed,
    });
  };

  const flushBuffer = () => {
    const rawText = currentBuffer.join('\n').trim();
    currentBuffer = [];
    if (!rawText || rawText.length < 20) return;

    if (rawText.length > MAX_CHUNK_CHARS) {
      const paragraphs = rawText.split(/\n\s*\n/);
      let subBuffer = '';
      for (const para of paragraphs) {
        if ((subBuffer + '\n\n' + para).length > TARGET_SUBCHUNK_CHARS && subBuffer.length > 200) {
          pushChunk(subBuffer);
          subBuffer = para;
        } else {
          subBuffer = subBuffer ? `${subBuffer}\n\n${para}` : para;
        }
      }
      // If a single paragraph still exceeds MAX_CHUNK_CHARS, split on newlines/length
      if (subBuffer.length > MAX_CHUNK_CHARS) {
        let start = 0;
        while (start < subBuffer.length) {
          pushChunk(subBuffer.slice(start, start + TARGET_SUBCHUNK_CHARS));
          start += TARGET_SUBCHUNK_CHARS;
        }
      } else {
        pushChunk(subBuffer);
      }
    } else {
      pushChunk(rawText);
    }
  };

  const courseRegex = /\b(BCA|BBA|BTech|BSc|MCA|MBA|B\.?Tech|B\.?Sc|B\.?C\.?A|B\.?B\.?A)\b/i;
  const semRegex = /\b(?:Semester|Sem|Term)\s*[:#-]?\s*([1-8IVX]+)\b/i;
  const majorSectionHeaderRegex =
    /^(?:#{1,2}\s+|\*\*\s*)?(?:Section\s*[:#-]?\s*)?(Admission|Fees|Fee Structure|Syllabus|Eligibility|Timetable|Schedule|Curriculum|Course Outline|Faculty|Guidelines|Grading|Attendance|Internship|Placement|Contact|Rules)\b/i;

  const isMajorBoundary = (t: string) => {
    if (!t) return false;
    return (
      /^#{1,2}\s+/.test(t) ||
      (semRegex.test(t) && t.length < 80) ||
      (majorSectionHeaderRegex.test(t) && t.length < 100)
    );
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentBuffer.length > 0) currentBuffer.push(line);
      continue;
    }

    const courseMatch = trimmed.match(courseRegex);
    const semMatch = trimmed.match(semRegex);
    const secMatch = trimmed.match(majorSectionHeaderRegex);
    const isBoundary = isMajorBoundary(trimmed);

    const newCourse = courseMatch && trimmed.length < 80 ? normalizeCourseTag(courseMatch[1]) : undefined;
    const newSemester = semMatch && trimmed.length < 80 ? normalizeSemesterTag(semMatch[1]) : undefined;
    const newSection =
      secMatch && trimmed.length < 100
        ? secMatch[1].trim()
        : /^#{1,2}\s+/.test(trimmed)
        ? trimmed.replace(/^#+\s*/, '').slice(0, 50).trim()
        : undefined;

    const semesterChanged = Boolean(newSemester && newSemester !== currentSemester);
    const sectionChanged = Boolean(newSection && newSection.toLowerCase() !== currentSection.toLowerCase());
    const courseChanged = Boolean(newCourse && newCourse !== currentCourse);

    const hasBody = currentBuffer.some((l) => {
      const t = l.trim();
      return t.length > 0 && !isMajorBoundary(t) && !(courseRegex.test(t) && t.length < 50);
    });

    if (isBoundary && hasBody && (semesterChanged || sectionChanged || courseChanged)) {
      flushBuffer();
    }

    if (newCourse) currentCourse = newCourse;
    if (newSemester) currentSemester = newSemester;
    if (newSection) currentSection = newSection;

    currentBuffer.push(line);
  }

  flushBuffer();

  // If no chunks were extracted (e.g. file was very short or non-standard), create at least one chunk
  if (chunks.length === 0 && sanitized.trim().length > 0) {
    chunks.push({
      id: `${params.fileId}_c1`,
      fileId: params.fileId,
      filename: params.filename,
      course: currentCourse,
      semester: currentSemester,
      section: currentSection,
      text: sanitized.trim().slice(0, MAX_CHUNK_CHARS),
    });
  }

  return chunks;
}

function detectCourseFromText(text: string): string | null {
  const match = text.match(/\b(BCA|BBA|BTech|BSc)\b/i);
  return match ? normalizeCourseTag(match[1]) : null;
}

function normalizeCourseTag(course: string): string {
  const upper = course.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (upper === 'BTECH') return 'BTech';
  if (upper === 'BSC') return 'BSc';
  if (upper === 'BCA') return 'BCA';
  if (upper === 'BBA') return 'BBA';
  return course.trim();
}

function normalizeSemesterTag(sem: string): string {
  const s = sem.toUpperCase().trim();
  const romanMap: Record<string, string> = {
    I: '1',
    II: '2',
    III: '3',
    IV: '4',
    V: '5',
    VI: '6',
    VII: '7',
    VIII: '8',
  };
  return romanMap[s] || s;
}

/**
 * Generate 768-dimensional vector embedding using gemini-embedding-2
 */
export async function generateGeminiEmbedding(text: string): Promise<number[]> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const response = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: text.slice(0, 8000),
    config: {
      outputDimensionality: 768,
    },
  });

  const values = response.embeddings?.[0]?.values;
  if (!values || !Array.isArray(values) || values.length === 0) {
    throw new Error('gemini-embedding-2 did not return vector values.');
  }

  return values;
}

const EMBED_RATE_LIMIT_PER_MIN = 80;
const EMBED_WINDOW_MS = 60_000;
const EMBED_MAX_RETRIES_429 = 5;
const EMBED_MIN_RETRY_MS = 60_000;
const embedRequestTimestamps: number[] = [];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return /\b429\b|RESOURCE_EXHAUSTED|rate[- ]?limit|quota/i.test(String(err || ''));
  }
  const rec = err as { status?: number; code?: number | string; message?: string };
  if (rec.status === 429 || rec.code === 429 || rec.code === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  return /\b429\b|RESOURCE_EXHAUSTED|rate[- ]?limit|quota/i.test(String(rec.message || ''));
}

export function parseRetryDelayMs(err: unknown, minMs = EMBED_MIN_RETRY_MS): number {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : (() => {
          try {
            return JSON.stringify(err || '');
          } catch {
            return String(err || '');
          }
        })();
  const match =
    raw.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i) ||
    raw.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i) ||
    raw.match(/retry[-_ ]?after["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)/i);
  if (match) {
    const parsedMs = Math.ceil(parseFloat(match[1]) * 1000) + 1000;
    return Math.max(minMs, parsedMs);
  }
  return minMs;
}

async function waitForEmbedRateLimit(onWait?: (waitMs: number) => void): Promise<void> {
  while (true) {
    const now = Date.now();
    while (
      embedRequestTimestamps.length > 0 &&
      now - embedRequestTimestamps[0] >= EMBED_WINDOW_MS
    ) {
      embedRequestTimestamps.shift();
    }
    if (embedRequestTimestamps.length < EMBED_RATE_LIMIT_PER_MIN) {
      embedRequestTimestamps.push(now);
      return;
    }
    const oldest = embedRequestTimestamps[0];
    const waitMs = Math.max(1000, EMBED_WINDOW_MS - (now - oldest) + 500);
    onWait?.(waitMs);
    await sleep(waitMs);
  }
}

export async function generateGeminiEmbeddingForSync(
  text: string,
  callbacks?: {
    onRateLimitWait?: (waitMs: number) => void;
    onRetry?: (attempt: number, waitMs: number) => void;
  }
): Promise<number[]> {
  for (let attempt = 0; attempt <= EMBED_MAX_RETRIES_429; attempt++) {
    await waitForEmbedRateLimit(callbacks?.onRateLimitWait);
    try {
      return await generateGeminiEmbedding(text);
    } catch (err) {
      if (isRateLimitError(err) && attempt < EMBED_MAX_RETRIES_429) {
        const waitMs = parseRetryDelayMs(err, EMBED_MIN_RETRY_MS);
        callbacks?.onRetry?.(attempt + 1, waitMs);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Failed to generate embedding after retries.');
}

async function fetchExistingVectorIds(
  index: NonNullable<ReturnType<typeof getPineconeIndex>>,
  ids: string[]
): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    try {
      const res = await index.fetch({ ids: batch });
      if (res?.records) {
        for (const id of Object.keys(res.records)) {
          existing.add(id);
        }
      }
    } catch (err) {
      console.error('Pinecone fetch existing IDs failed:', sanitizePineconeError(err));
    }
  }
  return existing;
}

/**
 * Save / Upsert a course file into Pinecone.
 * Splits file by course, section and semester and saves with 768-dim embeddings.
 */
export async function syncFileToPinecone(params: {
  fileId: string;
  filename: string;
  content: string;
  course?: string;
}): Promise<{ chunksCount: number }> {
  if (!hasPineconeConfig()) {
    return { chunksCount: 0 };
  }

  const index = getPineconeIndex();
  if (!index) {
    throw new Error('Pinecone index is not accessible.');
  }

  // 1. Delete old records for this fileId first
  await deleteFileFromPinecone(params.fileId);

  // 2. Chunk file
  const chunks = splitCourseContentBySections({
    fileId: params.fileId,
    filename: params.filename,
    content: params.content,
    defaultCourse: params.course,
  });

  if (chunks.length === 0) return { chunksCount: 0 };

  // 3. Generate embeddings with rate limiting + 429 retry and upsert each part
  for (const chunk of chunks) {
    const values = await generateGeminiEmbeddingForSync(
      `Course: ${chunk.course} | Semester: ${chunk.semester} | Section: ${chunk.section}\n${chunk.text}`
    );
    await index.upsert({
      records: [
        {
          id: chunk.id,
          values,
          metadata: {
            fileId: chunk.fileId,
            filename: chunk.filename,
            course: chunk.course,
            semester: chunk.semester,
            section: chunk.section,
            text: chunk.text,
          },
        },
      ],
    });
  }

  return { chunksCount: chunks.length };
}

/**
 * Delete all records belonging to a file from Pinecone.
 */
export async function deleteFileFromPinecone(fileId: string): Promise<void> {
  if (!hasPineconeConfig()) return;
  const index = getPineconeIndex();
  if (!index) return;

  try {
    await index.deleteMany({
      filter: {
        fileId: { $eq: fileId },
      },
    });
  } catch (err) {
    console.error(`Pinecone deleteMany for file ${fileId} failed:`, sanitizePineconeError(err));
  }
}

/**
 * Search Pinecone for context relevant to a query.
 * Returns only the matching parts.
 */
export async function searchPinecone(
  queryText: string,
  options?: {
    course?: string;
    semester?: string;
    topK?: number;
  }
): Promise<PineconeSearchResult[]> {
  if (!hasPineconeConfig()) return [];

  const index = getPineconeIndex();
  if (!index) return [];

  try {
    const queryVector = await generateGeminiEmbedding(queryText);

    const queryResponse = await index.query({
      vector: queryVector,
      topK: options?.topK || 6,
      includeMetadata: true,
    });

    const matches: PineconeSearchResult[] = [];
    for (const match of queryResponse.matches || []) {
      const meta = match.metadata as Record<string, any> | undefined;
      if (meta && typeof meta.text === 'string') {
        matches.push({
          id: match.id,
          score: match.score ?? 0,
          fileId: String(meta.fileId || ''),
          filename: String(meta.filename || 'Knowledge Base'),
          course: String(meta.course || 'General'),
          semester: String(meta.semester || 'All'),
          section: String(meta.section || 'General'),
          text: meta.text,
        });
      }
    }

    return matches;
  } catch (err) {
    console.error('Pinecone search error:', sanitizePineconeError(err));
    return [];
  }
}

export async function getPineconeStats(): Promise<{
  configured: boolean;
  indexName?: string;
  totalRecordCount?: number;
  dimension?: number;
  testedAt: string;
  reason?: string;
}> {
  const testedAt = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexName = process.env.PINECONE_INDEX?.trim();

  if (!apiKey || apiKey.startsWith('MY_')) {
    return {
      configured: false,
      totalRecordCount: 0,
      testedAt,
      reason: 'PINECONE_API_KEY secret is not configured in Settings > Secrets.',
    };
  }
  if (!indexName || indexName.startsWith('MY_')) {
    return {
      configured: false,
      totalRecordCount: 0,
      testedAt,
      reason: 'PINECONE_INDEX secret is not configured in Settings > Secrets.',
    };
  }

  try {
    const client = new Pinecone({ apiKey });
    const index = client.index({ name: indexName });
    const stats = await index.describeIndexStats();
    return {
      configured: true,
      indexName,
      totalRecordCount: stats.totalRecordCount ?? 0,
      dimension: stats.dimension || 768,
      testedAt,
    };
  } catch (err) {
    return {
      configured: false,
      indexName,
      totalRecordCount: 0,
      testedAt,
      reason: `Pinecone error: ${sanitizePineconeError(err)}`,
    };
  }
}

/**
 * Test Pinecone connection and fetch index stats.
 * Never exposes the PINECONE_API_KEY.
 */
export async function testPineconeConnection(): Promise<PineconeTestResult> {
  const testedAt = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexName = process.env.PINECONE_INDEX?.trim();

  if (!apiKey || apiKey.startsWith('MY_')) {
    return {
      success: false,
      testedAt,
      reason: 'PINECONE_API_KEY secret is not set or not configured in Settings > Secrets.',
    };
  }

  if (!indexName || indexName.startsWith('MY_')) {
    return {
      success: false,
      testedAt,
      reason: 'PINECONE_INDEX secret is not configured in Settings > Secrets.',
    };
  }

  try {
    const client = new Pinecone({ apiKey });
    const index = client.index({ name: indexName });

    // 1. Fetch real index stats from Pinecone
    const stats = await index.describeIndexStats();

    // 2. Verify Gemini embedding generation with gemini-embedding-2 (768-dim)
    const testEmbedding = await generateGeminiEmbedding('CampusGenie Pinecone verification');
    if (testEmbedding.length !== 768) {
      return {
        success: false,
        indexName,
        testedAt,
        reason: `Embedding dimension mismatch: expected 768 from gemini-embedding-2, got ${testEmbedding.length}.`,
      };
    }

    if (stats.dimension && stats.dimension !== 768) {
      return {
        success: false,
        indexName,
        totalRecordCount: stats.totalRecordCount ?? 0,
        dimension: stats.dimension,
        testedAt,
        reason: `Pinecone index "${indexName}" has dimension ${stats.dimension}, but gemini-embedding-2 is configured with outputDimensionality 768.`,
      };
    }

    return {
      success: true,
      indexName,
      totalRecordCount: stats.totalRecordCount ?? 0,
      dimension: stats.dimension || 768,
      testedAt,
    };
  } catch (err) {
    const sanitized = sanitizePineconeError(err);
    return {
      success: false,
      indexName,
      testedAt,
      reason: `Pinecone error: ${sanitized}`,
    };
  }
}

export interface PineconeSyncProgress {
  running: boolean;
  phase: 'idle' | 'preparing' | 'syncing' | 'waiting' | 'done' | 'error';
  completedParts: number;
  syncedParts: number;
  skippedParts: number;
  totalParts: number;
  syncedFiles: number;
  totalFiles: number;
  totalRecordCount?: number;
  waitSecondsRemaining?: number;
  retryAttempt?: number;
  message: string;
  testedAt?: string;
  reason?: string;
}

let currentSyncProgress: PineconeSyncProgress = {
  running: false,
  phase: 'idle',
  completedParts: 0,
  syncedParts: 0,
  skippedParts: 0,
  totalParts: 0,
  syncedFiles: 0,
  totalFiles: 0,
  message: '',
};

export function getPineconeSyncProgress(): PineconeSyncProgress {
  return { ...currentSyncProgress };
}

function nowTimeString(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatSyncMessage(
  completed: number,
  total: number,
  skipped: number,
  extra?: string
): string {
  const base = `${completed} of ${total} parts synced`;
  const skipNote = skipped > 0 ? ` (${skipped} already saved)` : '';
  return extra ? `${base}${skipNote} — ${extra}` : `${base}${skipNote}`;
}

/**
 * Bulk sync all knowledge base files to Pinecone with:
 * - Max 80 embedding requests per minute
 * - 429 retry waiting >= 60s, up to 5 retries
 * - Skipping parts already saved in Pinecone
 * - Incremental upserts so progress persists on failure
 */
export async function syncAllFilesToPinecone(
  files: Array<{ id: string; originalName: string; content: string; course?: string }>
): Promise<{
  success: boolean;
  syncedFiles: number;
  totalChunks: number;
  skippedChunks: number;
  totalRecordCount?: number;
  testedAt: string;
  reason?: string;
}> {
  const testedAt = nowTimeString();

  if (!hasPineconeConfig()) {
    const reason =
      'PINECONE_API_KEY or PINECONE_INDEX secret is missing. Configure both in Settings > Secrets to sync vectors.';
    currentSyncProgress = {
      running: false,
      phase: 'error',
      completedParts: 0,
      syncedParts: 0,
      skippedParts: 0,
      totalParts: 0,
      syncedFiles: 0,
      totalFiles: files.length,
      message: '',
      testedAt,
      reason,
    };
    return {
      success: false,
      syncedFiles: 0,
      totalChunks: 0,
      skippedChunks: 0,
      testedAt,
      reason,
    };
  }

  const index = getPineconeIndex();
  if (!index) {
    const reason = 'Pinecone index is not accessible.';
    currentSyncProgress = {
      running: false,
      phase: 'error',
      completedParts: 0,
      syncedParts: 0,
      skippedParts: 0,
      totalParts: 0,
      syncedFiles: 0,
      totalFiles: files.length,
      message: '',
      testedAt,
      reason,
    };
    return {
      success: false,
      syncedFiles: 0,
      totalChunks: 0,
      skippedChunks: 0,
      testedAt,
      reason,
    };
  }

  currentSyncProgress = {
    running: true,
    phase: 'preparing',
    completedParts: 0,
    syncedParts: 0,
    skippedParts: 0,
    totalParts: 0,
    syncedFiles: 0,
    totalFiles: files.length,
    message: 'Preparing parts and checking already saved records…',
    testedAt,
  };

  try {
    // 1. Split all files into larger section/semester chunks upfront so totalParts is exact
    const allChunks: PineconeChunk[] = [];
    for (const file of files) {
      const fileChunks = splitCourseContentBySections({
        fileId: file.id,
        filename: file.originalName,
        content: file.content,
        defaultCourse: file.course,
      });
      allChunks.push(...fileChunks);
    }

    const totalParts = allChunks.length;
    currentSyncProgress = {
      ...currentSyncProgress,
      phase: 'preparing',
      totalParts,
      message: `Checking ${totalParts} parts in Pinecone…`,
    };

    // 2. Skip parts already saved in Pinecone
    const existingIds = await fetchExistingVectorIds(
      index,
      allChunks.map((c) => c.id)
    );

    let syncedParts = 0;
    let skippedParts = 0;
    let completedParts = 0;

    currentSyncProgress = {
      ...currentSyncProgress,
      phase: 'syncing',
      totalParts,
      message: formatSyncMessage(0, totalParts, 0),
    };

    // 3. Embed & upsert missing parts one by one so progress is saved immediately
    for (const chunk of allChunks) {
      if (existingIds.has(chunk.id)) {
        skippedParts += 1;
        completedParts += 1;
        currentSyncProgress = {
          ...currentSyncProgress,
          phase: 'syncing',
          completedParts,
          syncedParts,
          skippedParts,
          waitSecondsRemaining: undefined,
          retryAttempt: undefined,
          message: formatSyncMessage(completedParts, totalParts, skippedParts),
        };
        continue;
      }

      const values = await generateGeminiEmbeddingForSync(
        `Course: ${chunk.course} | Semester: ${chunk.semester} | Section: ${chunk.section}\n${chunk.text}`,
        {
          onRateLimitWait: (waitMs) => {
            const secs = Math.ceil(waitMs / 1000);
            currentSyncProgress = {
              ...currentSyncProgress,
              phase: 'waiting',
              completedParts,
              syncedParts,
              skippedParts,
              waitSecondsRemaining: secs,
              retryAttempt: undefined,
              message: formatSyncMessage(
                completedParts,
                totalParts,
                skippedParts,
                `waiting ${secs}s (limit 80/min)`
              ),
            };
          },
          onRetry: (attempt, waitMs) => {
            const secs = Math.ceil(waitMs / 1000);
            currentSyncProgress = {
              ...currentSyncProgress,
              phase: 'waiting',
              completedParts,
              syncedParts,
              skippedParts,
              waitSecondsRemaining: secs,
              retryAttempt: attempt,
              message: formatSyncMessage(
                completedParts,
                totalParts,
                skippedParts,
                `rate limited (429), retrying in ${secs}s (attempt ${attempt}/${EMBED_MAX_RETRIES_429})`
              ),
            };
          },
        }
      );

      await index.upsert({
        records: [
          {
            id: chunk.id,
            values,
            metadata: {
              fileId: chunk.fileId,
              filename: chunk.filename,
              course: chunk.course,
              semester: chunk.semester,
              section: chunk.section,
              text: chunk.text,
            },
          },
        ],
      });

      syncedParts += 1;
      completedParts += 1;
      currentSyncProgress = {
        ...currentSyncProgress,
        phase: 'syncing',
        completedParts,
        syncedParts,
        skippedParts,
        waitSecondsRemaining: undefined,
        retryAttempt: undefined,
        message: formatSyncMessage(completedParts, totalParts, skippedParts),
      };
    }

    const stats = await index.describeIndexStats().catch(() => null);
    const totalRecordCount = stats?.totalRecordCount ?? completedParts;
    const finishedAt = nowTimeString();

    currentSyncProgress = {
      running: false,
      phase: 'done',
      completedParts,
      syncedParts,
      skippedParts,
      totalParts,
      syncedFiles: files.length,
      totalFiles: files.length,
      totalRecordCount,
      message: formatSyncMessage(completedParts, totalParts, skippedParts),
      testedAt: finishedAt,
    };

    return {
      success: true,
      syncedFiles: files.length,
      totalChunks: syncedParts,
      skippedChunks: skippedParts,
      totalRecordCount,
      testedAt: finishedAt,
    };
  } catch (err) {
    const reason = sanitizePineconeError(err);
    const finishedAt = nowTimeString();
    currentSyncProgress = {
      ...currentSyncProgress,
      running: false,
      phase: 'error',
      waitSecondsRemaining: undefined,
      retryAttempt: undefined,
      testedAt: finishedAt,
      reason,
      message:
        currentSyncProgress.totalParts > 0
          ? formatSyncMessage(
              currentSyncProgress.completedParts,
              currentSyncProgress.totalParts,
              currentSyncProgress.skippedParts,
              'stopped on error'
            )
          : 'Sync failed',
    };
    return {
      success: false,
      syncedFiles: 0,
      totalChunks: currentSyncProgress.syncedParts,
      skippedChunks: currentSyncProgress.skippedParts,
      testedAt: finishedAt,
      reason,
    };
  }
}

export function startPineconeSyncInBackground(
  files: Array<{ id: string; originalName: string; content: string; course?: string }>
): { alreadyRunning: boolean; progress: PineconeSyncProgress } {
  if (currentSyncProgress.running) {
    return { alreadyRunning: true, progress: getPineconeSyncProgress() };
  }
  currentSyncProgress = {
    running: true,
    phase: 'preparing',
    completedParts: 0,
    syncedParts: 0,
    skippedParts: 0,
    totalParts: 0,
    syncedFiles: 0,
    totalFiles: files.length,
    message: 'Starting sync…',
    testedAt: nowTimeString(),
  };
  void syncAllFilesToPinecone(files);
  return { alreadyRunning: false, progress: getPineconeSyncProgress() };
}

export function getTotalRecordCountFromStats(stats: {
  totalRecordCount?: number;
  namespaces?: Record<string, { recordCount?: number }>;
}): number {
  const topLevel = typeof stats.totalRecordCount === 'number' ? stats.totalRecordCount : 0;
  let namespaceSum = 0;
  if (stats.namespaces && typeof stats.namespaces === 'object') {
    for (const ns of Object.values(stats.namespaces)) {
      if (ns && typeof ns.recordCount === 'number') {
        namespaceSum += ns.recordCount;
      }
    }
  }
  return Math.max(topLevel, namespaceSum);
}

export function inspectPineconeIndexSchema(
  model: {
    dimension?: number;
    schema?: {
      fields?: Record<string, unknown>;
    };
  },
  statsDimension?: number
): {
  isPlainDense768: boolean;
  dimension?: number;
  hasIntegratedModel: boolean;
} {
  const fields = model.schema?.fields ?? {};
  let hasIntegratedModel = false;
  let hasSparseVector = false;
  let hasNonReservedDenseVector = false;
  let denseDimension: number | undefined;

  for (const [fieldName, rawField] of Object.entries(fields)) {
    if (!rawField || typeof rawField !== 'object') continue;
    const field = rawField as Record<string, unknown>;
    const type = field.type;
    if (
      type === 'semantic_text' ||
      (field.embed !== undefined && field.embed !== null) ||
      (field.sparseEmbed !== undefined && field.sparseEmbed !== null)
    ) {
      hasIntegratedModel = true;
    }
    if (type === 'sparse_vector' && fieldName !== '_sparse_values') {
      hasSparseVector = true;
    }
    if (type === 'dense_vector') {
      if (typeof field.dimension === 'number') {
        denseDimension = field.dimension;
      }
      if (fieldName !== '_values') {
        hasNonReservedDenseVector = true;
      }
    }
  }

  const resolvedDimension =
    denseDimension ??
    (typeof statsDimension === 'number' && statsDimension > 0 ? statsDimension : undefined) ??
    (typeof model.dimension === 'number' && model.dimension > 0 ? model.dimension : undefined);

  const isPlainDense768 =
    !hasIntegratedModel &&
    !hasSparseVector &&
    !hasNonReservedDenseVector &&
    resolvedDimension === 768;

  return {
    isPlainDense768,
    dimension: resolvedDimension,
    hasIntegratedModel,
  };
}

function isPineconeNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { name?: string; status?: number; message?: string };
  if (rec.name === 'PineconeNotFoundError' || rec.status === 404) return true;
  const msg = String(rec.message || '');
  return /\b404\b/i.test(msg) || /not found/i.test(msg);
}

/**
 * Safely ensure the configured Pinecone index is a plain serverless dense 768-dim index
 * (cosine, aws, us-east-1) with no integrated embedding model.
 * NEVER deletes an index whose record count is > 0 or cannot be verified as 0.
 */
export async function fixPineconeIndex(): Promise<PineconeFixIndexResult> {
  const testedAt = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexName = process.env.PINECONE_INDEX?.trim();

  if (!apiKey || apiKey.startsWith('MY_')) {
    return {
      success: false,
      testedAt,
      reason: 'PINECONE_API_KEY secret is not configured in Settings > Secrets.',
    };
  }
  if (!indexName || indexName.startsWith('MY_')) {
    return {
      success: false,
      testedAt,
      reason: 'PINECONE_INDEX secret is not configured in Settings > Secrets.',
    };
  }

  try {
    const client = new Pinecone({ apiKey });
    let exists = false;
    let existingModel: Awaited<ReturnType<typeof client.indexes.describe>> | null = null;

    // 1. Check current index
    try {
      existingModel = await client.indexes.describe(indexName);
      exists = true;
    } catch (describeErr) {
      if (isPineconeNotFoundError(describeErr)) {
        exists = false;
      } else {
        return {
          success: false,
          indexName,
          testedAt,
          reason: `Pinecone error: ${sanitizePineconeError(describeErr)}`,
        };
      }
    }

    if (exists && existingModel) {
      // Check record count safely before taking any action
      let stats: Awaited<ReturnType<ReturnType<typeof client.index>['describeIndexStats']>>;
      try {
        stats = await client.index({ name: indexName }).describeIndexStats();
      } catch (statsErr) {
        return {
          success: false,
          indexName,
          testedAt,
          reason: `Could not verify record count before deleting: ${sanitizePineconeError(statsErr)}`,
        };
      }

      const recordCount = getTotalRecordCountFromStats(stats);
      const inspection = inspectPineconeIndexSchema(existingModel, stats.dimension);

      if (inspection.isPlainDense768) {
        return {
          success: true,
          alreadyValid: true,
          recreated: false,
          indexName,
          dimension: inspection.dimension ?? 768,
          totalRecordCount: recordCount,
          ready: Boolean(existingModel.status?.ready),
          testedAt,
          message: `Index "${indexName}" is already a plain dense 768-dimension index (no integrated model). No changes needed.`,
        };
      }

      // 2. NEVER delete an index that has records
      if (recordCount > 0) {
        return {
          success: false,
          indexName,
          dimension: inspection.dimension,
          totalRecordCount: recordCount,
          ready: Boolean(existingModel.status?.ready),
          testedAt,
          reason: `Refusing to delete "${indexName}" because it contains ${recordCount} record(s).`,
        };
      }

      if (existingModel.deletionProtection === 'enabled') {
        return {
          success: false,
          indexName,
          dimension: inspection.dimension,
          totalRecordCount: 0,
          testedAt,
          reason: `Index "${indexName}" has deletion protection enabled. Disable it in the Pinecone console and retry.`,
        };
      }

      await client.indexes.delete(indexName);

      // 3. Wait until deleted (max 90s)
      const deleteDeadline = Date.now() + 90_000;
      let deleted = false;
      while (Date.now() < deleteDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          await client.indexes.describe(indexName);
        } catch (pollErr) {
          if (isPineconeNotFoundError(pollErr)) {
            deleted = true;
            break;
          }
          // Fallback: check list()
          const listed = await client.indexes.list().catch(() => null);
          if (listed && !(listed.indexes ?? []).some((idx) => idx.name === indexName)) {
            deleted = true;
            break;
          }
        }
      }

      if (!deleted) {
        return {
          success: false,
          indexName,
          testedAt,
          reason: `Timed out waiting for index "${indexName}" to finish deleting. Please try again in a moment.`,
        };
      }
    }

    // Create serverless dense 768 index (cosine, aws, us-east-1, no integrated model)
    const created = await client.indexes.create({
      name: indexName,
      schema: {
        fields: {
          _values: {
            type: 'dense_vector',
            dimension: 768,
            metric: 'cosine',
          },
        },
      },
      deployment: {
        deploymentType: 'managed',
        cloud: 'aws',
        region: 'us-east-1',
      },
      waitUntilReady: true,
      timeout: 120_000,
    });

    // 4. Verify real dimension & readiness
    const verified = await client.indexes.describe(indexName).catch(() => created);
    const newStats = await client
      .index({ name: indexName })
      .describeIndexStats()
      .catch(() => null);
    const statsDim =
      typeof newStats?.dimension === 'number' && newStats.dimension > 0
        ? newStats.dimension
        : undefined;
    const realDimension =
      statsDim ?? inspectPineconeIndexSchema(verified, statsDim).dimension;

    return {
      success: true,
      recreated: true,
      alreadyValid: false,
      indexName,
      dimension: realDimension,
      totalRecordCount: newStats ? getTotalRecordCountFromStats(newStats) : 0,
      ready: Boolean(verified.status?.ready),
      testedAt,
      message: `Index "${indexName}" is ready with ${realDimension} dimensions (dense, cosine, aws/us-east-1, no integrated embedding model).`,
    };
  } catch (err) {
    return {
      success: false,
      indexName,
      testedAt,
      reason: `Pinecone error: ${sanitizePineconeError(err)}`,
    };
  }
}
