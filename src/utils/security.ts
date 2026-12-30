import type { ManagedContact } from './chat.ts';
import type { UploadedDoc } from './geminiPrompt.ts';

function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, '');
}

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const SENSITIVE_FIELD_REGEX =
  /\b(date\s*of\s*birth|dob|register\s*num(?:ber)?|reg(?:istration)?\.?\s*no\.?|password|passcode)\s*[:=-]\s*([^\n,;]+)/gi;
const PHONE_CANDIDATE_REGEX =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{2,5}/g;

export function sanitizeTextForStudentAI(
  text: string,
  publicContacts: ManagedContact[]
): string {
  const allowedEmails = new Set(
    publicContacts
      .filter((c) => c.isPublic && c.email.trim())
      .map((c) => c.email.trim().toLowerCase())
  );
  const allowedPhones = new Set(
    publicContacts
      .filter((c) => c.isPublic && c.phone.trim())
      .map((c) => normalizePhoneDigits(c.phone))
      .filter((digits) => digits.length >= 7)
  );

  let sanitized = text.replace(SENSITIVE_FIELD_REGEX, (_match, label: string) => {
    return `${label}: [private information removed]`;
  });

  sanitized = sanitized.replace(EMAIL_REGEX, (emailMatch) => {
    if (allowedEmails.has(emailMatch.toLowerCase())) {
      return emailMatch;
    }
    return '[private email removed]';
  });

  sanitized = sanitized.replace(PHONE_CANDIDATE_REGEX, (candidate) => {
    // Avoid redacting standard dates like 2026-05-14 or 01/01/2027
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(candidate.trim())) {
      return candidate;
    }
    if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(candidate.trim())) {
      return candidate;
    }
    const digits = normalizePhoneDigits(candidate);
    if (digits.length < 8 || digits.length > 15) {
      return candidate;
    }
    if (allowedPhones.has(digits)) {
      return candidate;
    }
    // Also match last-10-digits when international prefix varies
    if (digits.length > 10) {
      const tail10 = digits.slice(-10);
      for (const allowed of allowedPhones) {
        if (allowed.endsWith(tail10) || tail10.endsWith(allowed)) {
          return candidate;
        }
      }
    }
    return '[private phone removed]';
  });

  return sanitized;
}

export function sanitizeDocsForStudentAI(
  docs: UploadedDoc[],
  contacts: ManagedContact[]
): {
  sanitizedDocs: UploadedDoc[];
  publicContacts: ManagedContact[];
} {
  const publicContacts = contacts.filter((c) => c.isPublic);
  const sanitizedDocs = docs.map((doc) => ({
    filename: doc.filename,
    content: sanitizeTextForStudentAI(doc.content, publicContacts),
  }));
  return { sanitizedDocs, publicContacts };
}

export interface ParsedContactDraft {
  name: string;
  roleOrEvent: string;
  email: string;
  phone: string;
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.map((c) => c.toLowerCase().trim()).join(' ');
  return (
    /\bname\b/.test(joined) &&
    (/\bemail\b/.test(joined) || /\bphone\b/.test(joined) || /\brole\b/.test(joined))
  );
}

export function parsePublicContactsTxt(content: string): ParsedContactDraft[] {
  const text = content.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];

  const results: ParsedContactDraft[] = [];

  // Check if content uses key: value blocks (e.g., Name: ... \n Role: ... \n Email: ... \n Phone: ...)
  const hasKeyValueBlocks =
    /(?:^|\n)\s*(?:name|contact\s*name)\s*[:-]/i.test(text) &&
    /(?:^|\n)\s*(?:email|phone|mobile|role|event|designation)\s*[:-]/i.test(text);

  if (hasKeyValueBlocks) {
    const blocks = text.split(/\n\s*\n|\n\s*---+\s*\n/);
    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      if (lines.length === 0) continue;

      let name = '';
      let roleOrEvent = '';
      let email = '';
      let phone = '';

      for (const line of lines) {
        const match = line.match(/^([A-Za-z /_-]{2,30})\s*[:=-]\s*(.+)$/);
        if (!match) continue;
        const key = match[1].toLowerCase().trim();
        const val = match[2].trim();
        if (key.includes('name')) name = val;
        else if (key.includes('role') || key.includes('event') || key.includes('designation') || key.includes('department')) {
          roleOrEvent = val;
        } else if (key.includes('mail')) email = val;
        else if (key.includes('phone') || key.includes('mobile') || key.includes('contact') || key.includes('tel')) {
          phone = val;
        }
      }

      if (name && (email || phone)) {
        results.push({
          name: name.slice(0, 80),
          roleOrEvent: (roleOrEvent || 'Campus Contact').slice(0, 100),
          email: email.slice(0, 120),
          phone: phone.slice(0, 30),
        });
      }
    }

    if (results.length > 0) return results;
  }

  // Line-by-line parsing for pipe, tab, semicolon, comma delimited, or free-form lines
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  for (const line of lines) {
    const delimiter = line.includes('|')
      ? '|'
      : line.includes('\t')
      ? '\t'
      : line.includes(';')
      ? ';'
      : line.includes(',')
      ? ','
      : null;

    if (delimiter) {
      const cells = line.split(delimiter).map((c) => c.trim()).filter(Boolean);
      if (cells.length === 0 || isHeaderRow(cells)) continue;

      let email = '';
      let phone = '';
      const textCells: string[] = [];

      for (const cell of cells) {
        const emailMatch = cell.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/);
        if (emailMatch && !email) {
          email = emailMatch[0];
          continue;
        }
        const digits = normalizePhoneDigits(cell);
        if (digits.length >= 7 && digits.length <= 15 && !/[A-Za-z]{2,}/.test(cell) && !phone) {
          phone = cell;
          continue;
        }
        textCells.push(cell);
      }

      const name = textCells[0] || '';
      const roleOrEvent = textCells[1] || 'Campus Contact';
      if (name && (email || phone)) {
        results.push({
          name: name.slice(0, 80),
          roleOrEvent: roleOrEvent.slice(0, 100),
          email: email.slice(0, 120),
          phone: phone.slice(0, 30),
        });
      }
      continue;
    }

    // Free-form line fallback: extract email and phone, split remaining text for name / role
    let remaining = line;
    const emailMatch = remaining.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/);
    const email = emailMatch ? emailMatch[0] : '';
    if (email) remaining = remaining.replace(email, ' ');

    let phone = '';
    const phoneMatches = remaining.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{2,5}/g);
    if (phoneMatches) {
      for (const candidate of phoneMatches) {
        const digits = normalizePhoneDigits(candidate);
        if (digits.length >= 8 && digits.length <= 15) {
          phone = candidate.trim();
          remaining = remaining.replace(candidate, ' ');
          break;
        }
      }
    }

    const cleanedParts = remaining
      .replace(/\s+[-–—]\s+/g, '|')
      .split('|')
      .map((s) => s.replace(/^[\s,:-]+|[\s,:-]+$/g, '').trim())
      .filter(Boolean);

    const name = cleanedParts[0] || '';
    const roleOrEvent = cleanedParts[1] || 'Campus Contact';

    if (name && (email || phone)) {
      results.push({
        name: name.slice(0, 80),
        roleOrEvent: roleOrEvent.slice(0, 100),
        email: email.slice(0, 120),
        phone: phone.slice(0, 30),
      });
    }
  }

  return results;
}
