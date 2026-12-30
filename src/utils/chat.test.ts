import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countContactMessagesByStatus,
  createConversationTitle,
  filterContactMessages,
  filterConversations,
  findCourseFileSummary,
  groupConversationsByDate,
  groupStudentMessagesByDay,
  normalizeContactMessageStatus,
  type ContactMessage,
  type Conversation,
  type ManagedContact,
} from './chat';
import {
  buildAdminSystemInstruction,
  buildCampusSystemInstruction,
  detectUploadedCourses,
} from './geminiPrompt';
import {
  parsePublicContactsTxt,
  sanitizeDocsForStudentAI,
  sanitizeTextForStudentAI,
} from './security';

test('createConversationTitle trims whitespace and truncates cleanly on word boundary', () => {
  assert.equal(createConversationTitle('   '), 'New chat');
  assert.equal(createConversationTitle('BCA fee structure?'), 'BCA fee structure?');

  const longTitle = createConversationTitle(
    'Can you explain the database management system syllabus topics for semester three?'
  );
  assert.ok(longTitle.length <= 45);
  assert.ok(longTitle.endsWith('…'));
});

test('groupConversationsByDate buckets conversations into Today, Yesterday, and Earlier', () => {
  const fixedNow = new Date('2026-10-15T15:00:00Z').getTime();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const sample: Conversation[] = [
    { id: '1', title: 'Today chat', updatedAt: fixedNow - hour, messages: [] },
    { id: '2', title: 'Yesterday chat', updatedAt: fixedNow - day - hour, messages: [] },
    { id: '3', title: 'Earlier chat', updatedAt: fixedNow - 3 * day, messages: [] },
  ];
  const groups = groupConversationsByDate(sample, fixedNow);

  assert.equal(groups.length, 3);
  assert.equal(groups[0].label, 'Today');
  assert.equal(groups[1].label, 'Yesterday');
  assert.equal(groups[2].label, 'Earlier');
});

test('groupStudentMessagesByDay groups messages by day and preserves deleted flag', () => {
  const t1 = new Date('2026-12-28T09:15:00').getTime();
  const t2 = new Date('2026-12-28T11:30:00').getTime();
  const t3 = new Date('2026-12-27T14:00:00').getTime();
  const convs: Conversation[] = [
    {
      id: 'c1',
      title: 'Deleted chat',
      updatedAt: t2,
      deletedByStudent: true,
      messages: [
        { id: 'm1', role: 'user', content: 'Hello', createdAt: t1 },
        { id: 'm2', role: 'assistant', content: 'Hi there', createdAt: t2 },
      ],
    },
    {
      id: 'c2',
      title: 'Active chat',
      updatedAt: t3,
      deletedByStudent: false,
      messages: [{ id: 'm3', role: 'user', content: 'Fee info?', createdAt: t3 }],
    },
  ];

  const grouped = groupStudentMessagesByDay(convs);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].dayKey, '2026-12-28');
  assert.equal(grouped[0].items.length, 2);
  assert.equal(grouped[0].items[0].deletedByStudent, true);
  assert.equal(grouped[1].dayKey, '2026-12-27');
  assert.equal(grouped[1].items[0].deletedByStudent, false);
});

test('filterConversations matches conversation title and message content case-insensitively', () => {
  const sample: Conversation[] = [
    {
      id: '1',
      title: 'BCA Syllabus',
      updatedAt: 1000,
      messages: [{ id: 'm1', role: 'user', content: 'Tell me about Operating Systems', createdAt: 1000 }],
    },
    {
      id: '2',
      title: 'Hostel Rules',
      updatedAt: 900,
      messages: [{ id: 'm2', role: 'user', content: 'What is the curfew time?', createdAt: 900 }],
    },
  ];
  assert.equal(filterConversations(sample, '').length, 2);
  assert.equal(filterConversations(sample, 'operating').length, 1);
  assert.equal(filterConversations(sample, 'hostel').length, 1);
  assert.equal(filterConversations(sample, 'nonexistent').length, 0);
});

test('detectUploadedCourses identifies uploaded and missing courses accurately', () => {
  const res = detectUploadedCourses([
    { filename: 'bca_syllabus.txt', content: 'BCA Semester 1: Programming in C' },
    { filename: 'fees.txt', content: 'BTech annual tuition fee is Rs. 1,20,000' },
  ]);

  assert.deepEqual(res.uploadedCourses, ['BCA', 'BTech']);
  assert.deepEqual(res.missingCourses, ['BBA', 'BSc']);
});

test('findCourseFileSummary matches explicit course tag and fallback filename', () => {
  const files = [
    { id: '1', originalName: 'sem_guide.txt', size: 100, uploadedAt: 10, lineCount: 4, course: 'BCA' as const },
    { id: '2', originalName: 'BBA_2027.txt', size: 200, uploadedAt: 20, lineCount: 8 },
  ];
  assert.equal(findCourseFileSummary(files, 'BCA')?.id, '1');
  assert.equal(findCourseFileSummary(files, 'BBA')?.id, '2');
  assert.equal(findCourseFileSummary(files, 'BTech'), undefined);
});

test('sanitizeTextForStudentAI strips private emails, phones, DOB, reg no, and passwords while preserving approved public contacts', () => {
  const publicContacts: ManagedContact[] = [
    {
      id: 'pub-1',
      name: 'Fest Coordinator',
      roleOrEvent: 'Annual Tech Fest',
      email: 'fest@college.edu',
      phone: '+91 98765 43210',
      isPublic: true,
      createdAt: 1,
    },
  ];

  const rawText = [
    'Student email: private.student@gmail.com',
    'Student phone: 9123456789',
    'Date of Birth: 2006-05-14',
    'Register Number: BCA2026042',
    'Password: supersecret',
    'Admission starts: 2027-01-01',
    'Tuition Fee: ₹50,000 per year',
    'For event info email fest@college.edu or call +91 98765 43210.',
  ].join('\n');

  const safe = sanitizeTextForStudentAI(rawText, publicContacts);
  assert.doesNotMatch(safe, /private\.student@gmail\.com/);
  assert.doesNotMatch(safe, /9123456789/);
  assert.doesNotMatch(safe, /2006-05-14/);
  assert.doesNotMatch(safe, /BCA2026042/);
  assert.doesNotMatch(safe, /supersecret/);

  assert.match(safe, /2027-01-01/);
  assert.match(safe, /₹50,000/);
  assert.match(safe, /fest@college\.edu/);
  assert.match(safe, /\+91 98765 43210/);
});

test('sanitizeDocsForStudentAI omits private contacts from publicContacts list', () => {
  const contacts: ManagedContact[] = [
    {
      id: 'c1',
      name: 'Public Coordinator',
      roleOrEvent: 'Sports',
      email: 'sports@college.edu',
      phone: '9988776655',
      isPublic: true,
      createdAt: 1,
    },
    {
      id: 'c2',
      name: 'Private Staff',
      roleOrEvent: 'Internal',
      email: 'internal@college.edu',
      phone: '8877665544',
      isPublic: false,
      createdAt: 2,
    },
  ];

  const { sanitizedDocs, publicContacts } = sanitizeDocsForStudentAI(
    [{ filename: 'info.txt', content: 'Call internal@college.edu or 8877665544' }],
    contacts
  );
  assert.equal(publicContacts.length, 1);
  assert.equal(publicContacts[0].name, 'Public Coordinator');
  assert.doesNotMatch(sanitizedDocs[0].content, /internal@college\.edu/);
  assert.doesNotMatch(sanitizedDocs[0].content, /8877665544/);
});

test('parsePublicContactsTxt extracts pipe-delimited, CSV, and key-value contact blocks', () => {
  const delimited = [
    'Name, Role, Email, Phone',
    'Dr. Meera Nair | Tech Fest Coordinator | meera@college.edu | +91 98765 43210',
    'Prof. Arjun Rao, Sports Club, arjun@college.edu, 9123456789',
  ].join('\n');

  const parsed1 = parsePublicContactsTxt(delimited);
  assert.equal(parsed1.length, 2);
  assert.equal(parsed1[0].name, 'Dr. Meera Nair');
  assert.equal(parsed1[0].roleOrEvent, 'Tech Fest Coordinator');
  assert.equal(parsed1[0].email, 'meera@college.edu');
  assert.equal(parsed1[0].phone, '+91 98765 43210');
  assert.equal(parsed1[1].name, 'Prof. Arjun Rao');

  const keyVal = [
    'Name: Priya Menon',
    'Event: Cultural Night',
    'Email: priya@college.edu',
    'Phone: 9988776655',
    '',
    'Name: Rahul Verma',
    'Role: Placement Cell',
    'Phone: 8877665544',
  ].join('\n');

  const parsed2 = parsePublicContactsTxt(keyVal);
  assert.equal(parsed2.length, 2);
  assert.equal(parsed2[0].roleOrEvent, 'Cultural Night');
  assert.equal(parsed2[1].name, 'Rahul Verma');
  assert.equal(parsed2[1].phone, '8877665544');
});

test('buildCampusSystemInstruction uses customPrompt, expands <firstName>, and enforces privacy', () => {
  const instruction = buildCampusSystemInstruction(
    { firstName: 'Aarav', course: 'BCA', semester: '3' },
    [{ filename: 'bca.txt', content: 'BCA Fee: ₹60,000 per year' }],
    {
      customPrompt: 'Always greet <firstName> warmly and answer strictly from college data.',
      publicContacts: [
        {
          id: 'p1',
          name: 'Prof. Nair',
          roleOrEvent: 'Tech Fest',
          email: 'fest@college.edu',
          phone: '9876543210',
          isPublic: true,
          createdAt: 1,
        },
      ],
    }
  );

  assert.match(instruction, /Always greet Aarav warmly/);
  assert.match(instruction, /APPROVED PUBLIC CONTACTS:/);
  assert.match(instruction, /fest@college\.edu/);
  assert.match(instruction, /NEVER share or reveal any student or private person phone number/);
});

test('buildAdminSystemInstruction enforces admin missing-data message and includes uploaded file text', () => {
  const instruction = buildAdminSystemInstruction([
    { filename: 'bca.txt', content: 'BCA admission starts on 1 January 2027.' },
  ]);

  assert.match(instruction, /Sorry, this data is not available\. It has not been uploaded\./);
  assert.match(instruction, /bca\.txt/);
  assert.match(instruction, /1 January 2027/);
});

test('normalizeContactMessageStatus maps statuses cleanly', () => {
  assert.equal(normalizeContactMessageStatus('pending'), 'New');
  assert.equal(normalizeContactMessageStatus('new'), 'New');
  assert.equal(normalizeContactMessageStatus('replied'), 'Replied');
  assert.equal(normalizeContactMessageStatus('resolved'), 'Resolved');
});

test('countContactMessagesByStatus and filterContactMessages filter by status and search query', () => {
  const sample: ContactMessage[] = [
    {
      id: 'm1',
      studentId: 's1',
      studentName: 'Aarav Sharma',
      registerNumber: 'BCA2026001',
      subject: 'Fee deadline',
      message: 'When is the fee due?',
      createdAt: 100,
      status: 'pending',
    },
    {
      id: 'm2',
      studentId: 's2',
      studentName: 'Diya Patel',
      registerNumber: 'BBA2026014',
      subject: 'Lab timings',
      message: 'Is the lab open on Saturday?',
      createdAt: 200,
      status: 'replied',
    },
    {
      id: 'm3',
      studentId: 's3',
      studentName: 'Rohan Nair',
      registerNumber: 'BTECH2026008',
      subject: 'ID card issue',
      message: 'Lost my library card',
      createdAt: 300,
      status: 'resolved',
    },
  ];

  const counts = countContactMessagesByStatus(sample);
  assert.deepEqual(counts, { all: 3, New: 1, Replied: 1, Resolved: 1 });

  assert.equal(filterContactMessages(sample, 'all', '').length, 3);
  assert.deepEqual(
    filterContactMessages(sample, 'New', '').map((m) => m.id),
    ['m1']
  );
  assert.deepEqual(
    filterContactMessages(sample, 'Replied', '').map((m) => m.id),
    ['m2']
  );
  assert.deepEqual(
    filterContactMessages(sample, 'Resolved', '').map((m) => m.id),
    ['m3']
  );
  assert.deepEqual(
    filterContactMessages(sample, 'all', 'bba2026014').map((m) => m.id),
    ['m2']
  );
  assert.deepEqual(
    filterContactMessages(sample, 'New', 'library'),
    []
  );
});

test('splitCourseContentBySections splits by course, section, and semester and strips credentials', async () => {
  const { splitCourseContentBySections } = await import('../../server/pinecone');
  const doc = `
Course: BCA
Semester 1
Section: Fees Structure
The annual tuition fee for BCA is Rs 55,000.
Admin contact password: mySecretPassword123

Semester 2
Section: Syllabus
Unit 1: Object-Oriented Programming with Java.
Topics include classes, inheritance, polymorphism.
`;
  const chunks = splitCourseContentBySections({
    fileId: 'file-test-1',
    filename: 'BCA_Course_Details.txt',
    content: doc,
  });

  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].course, 'BCA');
  assert.equal(chunks[0].semester, '1');
  assert.ok(chunks[0].text.includes('55,000'));
  assert.ok(!chunks[0].text.includes('mySecretPassword123'));

  const chunk2 = chunks.find((c) => c.semester === '2');
  assert.ok(chunk2);
  assert.equal(chunk2?.course, 'BCA');
  assert.ok(chunk2?.section.toLowerCase().includes('unit') || chunk2?.section.toLowerCase().includes('syllabus'));
  assert.ok(chunk2?.text.includes('Java'));
});

test('inspectPineconeIndexSchema distinguishes integrated 1024 index from plain dense 768 index', async () => {
  const { inspectPineconeIndexSchema, getTotalRecordCountFromStats } = await import('../../server/pinecone');

  // Legacy createForModel integrated llama 1024 index
  const integratedLegacy = inspectPineconeIndexSchema(
    {
      schema: {
        fields: {
          chunk_text: { type: 'semantic_text', model: 'llama-text-embed-v2', dimension: 1024 },
        },
      },
    },
    1024
  );
  assert.equal(integratedLegacy.isPlainDense768, false);
  assert.equal(integratedLegacy.hasIntegratedModel, true);

  // Schema-based integrated embed string field
  const integratedModern = inspectPineconeIndexSchema({
    schema: {
      fields: {
        text: { type: 'string', embed: { model: 'llama-text-embed-v2', dimension: 1024 } },
      },
    },
  });
  assert.equal(integratedModern.isPlainDense768, false);
  assert.equal(integratedModern.hasIntegratedModel, true);

  // Plain dense 768 index (reserved _values and _sparse_values fields, no integrated model)
  const plainDense768 = inspectPineconeIndexSchema(
    {
      schema: {
        fields: {
          _values: { type: 'dense_vector', dimension: 768, metric: 'cosine' },
          _sparse_values: { type: 'sparse_vector' },
        },
      },
    },
    768
  );
  assert.equal(plainDense768.isPlainDense768, true);
  assert.equal(plainDense768.dimension, 768);
  assert.equal(plainDense768.hasIntegratedModel, false);

  // Record count safety helper
  assert.equal(getTotalRecordCountFromStats({ totalRecordCount: 0, namespaces: {} }), 0);
  assert.equal(getTotalRecordCountFromStats({ totalRecordCount: 5 }), 5);
  assert.equal(
    getTotalRecordCountFromStats({
      totalRecordCount: 0,
      namespaces: { ns1: { recordCount: 3 } },
    }),
    3
  );
});

test('Pinecone sync helpers detect 429, enforce >=60s retry delay, and keep each semester/section together', async () => {
  const { isRateLimitError, parseRetryDelayMs, splitCourseContentBySections } = await import(
    '../../server/pinecone'
  );

  assert.equal(isRateLimitError({ status: 429, message: 'Too Many Requests' }), true);
  assert.equal(isRateLimitError(new Error('RESOURCE_EXHAUSTED: quota exceeded')), true);
  assert.equal(isRateLimitError(new Error('Invalid API key')), false);

  // Always at least 60s
  assert.equal(parseRetryDelayMs(new Error('Please retry in 18.4s')), 60_000);
  assert.equal(parseRetryDelayMs(new Error('No retry hint')), 60_000);
  // Honors longer retry delays
  assert.equal(parseRetryDelayMs(new Error('"retryDelay":"75s"')), 76_000);

  // Keeps multiple units inside the same semester in a single larger part
  const semDoc = `
Course: BCA
Semester 1
Section: Syllabus
Unit 1: Programming Fundamentals with C. Variables, loops, and functions.
Unit 2: Arrays, Pointers, and Structures with practical lab exercises.
Unit 3: File Handling and Dynamic Memory Allocation concepts.
`;
  const parts = splitCourseContentBySections({
    fileId: 'bca-large-1',
    filename: 'BCA_Syllabus.txt',
    content: semDoc,
  });
  assert.equal(parts.length, 1);
  assert.equal(parts[0].semester, '1');
  assert.ok(parts[0].text.includes('Unit 1'));
  assert.ok(parts[0].text.includes('Unit 3'));
});
