import { useState, type FormEvent } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import {
  COURSE_OPTIONS,
  SEMESTER_OPTIONS,
  type CourseOption,
  type StudentProfile,
} from '../utils/chat';

interface ProfilePageProps {
  token: string;
  student: StudentProfile;
  onProfileUpdated: (user: StudentProfile) => void;
  onBackToChat: () => void;
}

export function ProfilePage({
  token,
  student,
  onProfileUpdated,
  onBackToChat,
}: ProfilePageProps) {
  const [firstName, setFirstName] = useState(student.firstName);
  const [lastName, setLastName] = useState(student.lastName);
  const [dateOfBirth, setDateOfBirth] = useState(student.dateOfBirth);
  const [course, setCourse] = useState<CourseOption>(student.course);
  const [semester, setSemester] = useState(student.semester);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSavedNotice(false);
    setIsSaving(true);

    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          firstName,
          lastName,
          dateOfBirth,
          course,
          semester,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update profile.');
      }

      onProfileUpdated(data.user);
      setSavedNotice(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const editableInputClass =
    'h-11 w-full rounded-xl border border-[#DFDBD2] bg-[#FAF9F6] px-3.5 text-sm text-[#1A1916] focus:border-[#1B4332] focus:bg-white focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788] dark:focus:bg-[#151816]';
  const readonlyInputClass =
    'h-11 w-full cursor-not-allowed rounded-xl border border-[#E4E0D8] bg-[#F2F0EA] px-3.5 text-sm text-[#64615A] focus:outline-none dark:border-[#262A27] dark:bg-[#141715] dark:text-[#8C8980]';

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-xl">
        <button
          type="button"
          onClick={onBackToChat}
          className="mb-6 inline-flex h-10 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-[#64615A] transition-colors hover:bg-[#EFECE4] hover:text-[#1A1916] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:text-[#9C9990] dark:hover:bg-[#232724] dark:hover:text-[#F2F0EB]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to chat</span>
        </button>

        <div className="rounded-2xl border border-[#E4E0D8] bg-white p-6 sm:p-8 dark:border-[#292D2A] dark:bg-[#191C1A]">
          <h1
            className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Student Profile
          </h1>
          <p className="mt-1.5 text-sm text-[#64615A] dark:text-[#9C9990]">
            View your academic registration details and keep your profile up to date.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
            >
              {errorMessage}
            </div>
          )}

          {savedNotice && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-3.5 py-2.5 text-sm text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>Profile saved.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-first-name"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  First Name
                </label>
                <input
                  id="profile-first-name"
                  type="text"
                  required
                  maxLength={50}
                  value={firstName}
                  onChange={(e) => {
                    setFirstName(e.target.value);
                    setSavedNotice(false);
                  }}
                  className={editableInputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="profile-last-name"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Last Name
                </label>
                <input
                  id="profile-last-name"
                  type="text"
                  required
                  maxLength={50}
                  value={lastName}
                  onChange={(e) => {
                    setLastName(e.target.value);
                    setSavedNotice(false);
                  }}
                  className={editableInputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-register-number"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Register Number
                </label>
                <input
                  id="profile-register-number"
                  type="text"
                  readOnly
                  value={student.registerNumber}
                  className={`${readonlyInputClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor="profile-dob"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Date of Birth
                </label>
                <input
                  id="profile-dob"
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => {
                    setDateOfBirth(e.target.value);
                    setSavedNotice(false);
                  }}
                  className={editableInputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-course"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Course
                </label>
                <select
                  id="profile-course"
                  value={course}
                  onChange={(e) => {
                    setCourse(e.target.value as CourseOption);
                    setSavedNotice(false);
                  }}
                  className={editableInputClass}
                >
                  {COURSE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-semester"
                  className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
                >
                  Semester
                </label>
                <select
                  id="profile-semester"
                  value={semester}
                  onChange={(e) => {
                    setSemester(e.target.value);
                    setSavedNotice(false);
                  }}
                  className={editableInputClass}
                >
                  {SEMESTER_OPTIONS.map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="mb-1.5 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                readOnly
                value={student.email}
                className={readonlyInputClass}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="flex min-h-[44px] items-center justify-center rounded-xl bg-[#1B4332] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4332] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
              >
                {isSaving ? 'Saving…' : 'Save profile'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
