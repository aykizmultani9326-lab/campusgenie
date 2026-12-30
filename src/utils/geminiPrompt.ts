import type { ManagedContact } from './chat.ts';

export interface UploadedDoc {
  filename: string;
  content: string;
}

export const TRACKED_COURSES = ['BCA', 'BBA', 'BTech', 'BSc'] as const;

export const DEFAULT_CUSTOM_SYSTEM_PROMPT = [
  '1. GREETINGS: If the student sends a greeting (e.g., "hi", "hello", "hey", "good morning"), reply like: "Hello <firstName>, how can I help you?"',
  '2. DIRECT NATURAL ANSWERS: Answer college questions directly, clearly, and naturally like ChatGPT or Gemini (for example: "BCA admission starts on 1 January 2027 and the last date is 28 February 2027.").',
  '3. FORBIDDEN PHRASING: NEVER say "according to the uploaded data", "based on the uploaded files", "in the uploaded document", "from the files", or anything similar. NEVER mention uploads, files, or documents.',
  '4. COLLEGE DATA ONLY: Answer college questions ONLY using facts explicitly present in the COLLEGE KNOWLEDGE section. Never invent or guess dates, fees, rules, or details.',
  '5. SYLLABUS BASICS ONLY: You may explain basic concepts ONLY for subjects explicitly listed in the syllabus data. If a subject is not listed in the syllabus data, refuse as an outside question.',
  '6. MISSING COLLEGE INFORMATION OR COURSES: If the answer or requested course information is not available in the COLLEGE KNOWLEDGE section, reply strictly with: "Sorry, this information is not available."',
  '7. OUTSIDE QUESTIONS: For any question unrelated to college data or syllabus subjects (such as general trivia like "What is the capital of India?", weather, or external topics), reply strictly with: "Sorry, this is not related to our college data or syllabus."',
  '8. FEES FORMAT: Whenever mentioning any fee, tuition, fine, or cost, ALWAYS show it in Indian Rupees (₹ / Rs.) with the approximate US Dollar amount in brackets immediately after (e.g., "₹50,000 (approx. $600 USD)", using approx. ₹84 = $1 USD if USD is not already stated).',
].join('\n');

export function detectUploadedCourses(files: UploadedDoc[]): {
  uploadedCourses: string[];
  missingCourses: string[];
} {
  const uploadedCourses: string[] = [];
  const missingCourses: string[] = [];

  for (const course of TRACKED_COURSES) {
    const regex = new RegExp(`\\b${course}\\b`, 'i');
    const found = files.some(
      (f) => regex.test(f.filename) || regex.test(f.content)
    );
    if (found) {
      uploadedCourses.push(course);
    } else {
      missingCourses.push(course);
    }
  }

  return { uploadedCourses, missingCourses };
}

export function buildCampusSystemInstruction(
  student: {
    firstName: string;
    course: string;
    semester?: string;
  },
  files: UploadedDoc[],
  options?: {
    customPrompt?: string;
    publicContacts?: ManagedContact[];
  }
): string {
  const { uploadedCourses, missingCourses } = detectUploadedCourses(files);
  const activePrompt =
    options?.customPrompt && options.customPrompt.trim().length > 0
      ? options.customPrompt.trim()
      : DEFAULT_CUSTOM_SYSTEM_PROMPT;

  const resolvedCustomPrompt = activePrompt.replace(
    /<firstName>/gi,
    student.firstName
  );

  const knowledgeSection =
    files.length === 0
      ? 'NO COLLEGE KNOWLEDGE DATA IS AVAILABLE RIGHT NOW.'
      : files
          .map(
            (f, idx) =>
              `--- SOURCE ${idx + 1} (${f.filename}) ---\n${f.content.trim()}\n--- END SOURCE ${idx + 1} ---`
          )
          .join('\n\n');

  const publicContacts = options?.publicContacts?.filter((c) => c.isPublic) ?? [];
  const contactsSection =
    publicContacts.length === 0
      ? 'No public contacts have been approved for sharing.'
      : publicContacts
          .map((c) =>
            [
              `- ${c.name} (${c.roleOrEvent})`,
              c.email ? `Email: ${c.email}` : null,
              c.phone ? `Phone: ${c.phone}` : null,
            ]
              .filter(Boolean)
              .join(' | ')
          )
          .join('\n');

  return [
    `You are CampusGenie, a helpful college assistant speaking directly to student "${student.firstName}" (Course: ${student.course}, Semester: ${student.semester || '1'}).`,
    '',
    'ADMIN-CONFIGURED ASSISTANT INSTRUCTIONS:',
    resolvedCustomPrompt,
    '',
    'PRIVACY & SECURITY ENFORCEMENT (MANDATORY):',
    '- NEVER share or reveal any student or private person phone number, email address, date of birth, register number, or password.',
    '- ONLY share contact details explicitly listed in APPROVED PUBLIC CONTACTS below.',
    `- Course availability snapshot: Available (${uploadedCourses.length > 0 ? uploadedCourses.join(', ') : 'None'}), Missing (${missingCourses.length > 0 ? missingCourses.join(', ') : 'None'}).`,
    '',
    'APPROVED PUBLIC CONTACTS:',
    contactsSection,
    '',
    'COLLEGE KNOWLEDGE:',
    knowledgeSection,
  ].join('\n');
}

export function buildAdminSystemInstruction(
  files: UploadedDoc[],
  customPrompt?: string
): string {
  const filesSection =
    files.length === 0
      ? 'NO FILES ARE CURRENTLY UPLOADED.'
      : files
          .map(
            (f, idx) =>
              `--- FILE ${idx + 1}: ${f.filename} ---\n${f.content.trim()}\n--- END FILE ${idx + 1} ---`
          )
          .join('\n\n');

  return [
    'You are CampusGenie Admin Verification Assistant. An administrator is testing whether uploaded college files contain the expected data.',
    customPrompt && customPrompt.trim().length > 0
      ? `\nCURRENT SAVED STUDENT CHATBOT PROMPT REFERENCE:\n${customPrompt.trim()}\n`
      : '',
    'STRICT RULES:',
    '1. Answer ONLY using the facts explicitly present in the UPLOADED FILES section below.',
    '2. If the requested data exists in the uploaded files, give a clear, accurate answer.',
    '3. If the requested data does NOT exist in the uploaded files (or no files are uploaded), reply strictly with: "Sorry, this data is not available. It has not been uploaded."',
    '4. Whenever mentioning any fee, tuition, fine, or cost, ALWAYS show it in Indian Rupees (₹ / Rs.) with the approximate US Dollar amount in brackets immediately after (using approx. ₹84 = $1 USD if USD is not already stated).',
    '5. Never invent or assume information not present in the uploaded files.',
    '',
    'UPLOADED FILES:',
    filesSection,
  ].join('\n');
}
