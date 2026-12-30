import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Paperclip,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type { ManagedContact } from '../../utils/chat';
import {
  parsePublicContactsTxt,
  type ParsedContactDraft,
} from '../../utils/security';

interface AdminSecurityPanelProps {
  token: string;
  onSessionExpired: () => void;
}

export function AdminSecurityPanel({
  token,
  onSessionExpired,
}: AdminSecurityPanelProps) {
  const [contacts, setContacts] = useState<ManagedContact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [roleOrEvent, setRoleOrEvent] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [isAdding, setIsAdding] = useState(false);

  // Attached .txt public contacts preview state (must be confirmed before saving)
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [draftContacts, setDraftContacts] = useState<ParsedContactDraft[]>([]);
  const [isSavingDrafts, setIsSavingDrafts] = useState(false);
  const attachInputRef = useRef<HTMLInputElement | null>(null);

  const loadContacts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/security/contacts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load security contacts.');
      }
      setContacts(Array.isArray(data.contacts) ? data.contacts : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load security contacts.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, [token]);

  const handleAttachFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);

    if (!file.name.toLowerCase().endsWith('.txt')) {
      setError('Please attach a valid .txt file of public contacts.');
      if (attachInputRef.current) attachInputRef.current.value = '';
      return;
    }

    if (file.size > 1_000_000) {
      setError('Attached file must be 1 MB or smaller.');
      if (attachInputRef.current) attachInputRef.current.value = '';
      return;
    }

    try {
      const text = await file.text();
      const parsed = parsePublicContactsTxt(text);
      if (parsed.length === 0) {
        throw new Error(
          'No contacts could be parsed from that .txt file. Include names with an email or phone number.'
        );
      }
      setAttachedFileName(file.name);
      setDraftContacts(parsed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not read attached contacts file.'
      );
    } finally {
      if (attachInputRef.current) attachInputRef.current.value = '';
    }
  };

  const handleUpdateDraft = (
    index: number,
    field: keyof ParsedContactDraft,
    value: string
  ) => {
    setDraftContacts((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveDraft = (index: number) => {
    setDraftContacts((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCancelImport = () => {
    setAttachedFileName(null);
    setDraftContacts([]);
  };

  const handleConfirmSaveDrafts = async () => {
    if (draftContacts.length === 0) return;
    setError(null);
    setNotice(null);
    setIsSavingDrafts(true);

    try {
      const res = await fetch('/api/admin/security/contacts/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          contacts: draftContacts.map((c) => ({
            ...c,
            isPublic: true,
          })),
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not save imported public contacts.');
      }
      const created = Array.isArray(data.contacts)
        ? (data.contacts as ManagedContact[])
        : [];
      setContacts((prev) => [...created, ...prev]);
      setNotice(
        `Saved ${created.length} public contact${created.length === 1 ? '' : 's'} from "${attachedFileName}".`
      );
      setAttachedFileName(null);
      setDraftContacts([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save contacts.');
    } finally {
      setIsSavingDrafts(false);
    }
  };

  const handleAddContact = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setIsAdding(true);

    try {
      const res = await fetch('/api/admin/security/contacts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          roleOrEvent,
          email,
          phone,
          isPublic,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not add contact.');
      }
      if (data.contact) {
        setContacts((prev) => [data.contact, ...prev]);
      }
      setName('');
      setRoleOrEvent('');
      setEmail('');
      setPhone('');
      setIsPublic(true);
      setNotice('Contact saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save contact.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleTogglePublic = async (contact: ManagedContact) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/security/contacts/${encodeURIComponent(contact.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ isPublic: !contact.isPublic }),
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update visibility.');
      }
      if (data.contact) {
        setContacts((prev) =>
          prev.map((c) => (c.id === contact.id ? data.contact : c))
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/security/contacts/${encodeURIComponent(contactId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete contact.');
      }
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const inputClass =
    'h-10 w-full rounded-xl border border-[#DFDBD2] bg-[#FAF9F6] px-3 text-sm text-[#1A1916] placeholder:text-[#8C8980] focus:border-[#1B4332] focus:bg-white focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB] dark:focus:border-[#52B788]';

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Security & Public Contacts
          </h1>
          <p className="mt-1 text-sm text-[#64615A] dark:text-[#9C9990]">
            Private student details (phone numbers, emails, dates of birth, register numbers, and passwords) are stripped on the server before any Gemini API call. Only contacts marked as Public below can be shared.
          </p>
        </div>

        {/* Server Protection Summary Banner */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#1B4332]/20 bg-[#ECFDF5]/60 p-4 text-xs leading-relaxed text-[#1B4332] dark:border-[#52B788]/25 dark:bg-[#14261D]/60 dark:text-[#A7F3D0]">
          <Shield className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-semibold">Server-side PII redaction is active:</span>{' '}
            Any unapproved email, phone number, date of birth, register number, or
            password is filtered out before context reaches Gemini.
          </div>
        </div>

        {/* Attach Public Contacts .txt File Card */}
        <div className="rounded-2xl border border-[#E4E0D8] bg-white p-5 space-y-4 dark:border-[#292D2A] dark:bg-[#191C1A]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                Import Public Contacts File
              </h2>
              <p className="mt-0.5 text-xs text-[#64615A] dark:text-[#9C9990]">
                Attach a <code className="font-mono">.txt</code> file of public contacts to review in a table before saving. Contact files do not count as course knowledge files.
              </p>
            </div>

            <div>
              <input
                ref={attachInputRef}
                id="security-attach-file"
                type="file"
                accept=".txt,text/plain"
                onChange={handleAttachFileChange}
                className="sr-only"
              />
              <label
                htmlFor="security-attach-file"
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white transition-colors hover:bg-[#143326] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span>Attach File</span>
              </label>
            </div>
          </div>

          {draftContacts.length > 0 && (
            <div
              data-testid="security-contacts-preview"
              className="space-y-3 border-t border-[#E4E0D8] pt-4 dark:border-[#262A27]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                  Review contacts from <span className="font-mono">{attachedFileName}</span> ({draftContacts.length})
                </div>
                <span className="text-[11px] text-[#64615A] dark:text-[#9C9990]">
                  Confirm below before saving as Public contacts
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E4E0D8] dark:border-[#292D2A]">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E0D8] bg-[#F2F0EA]/70 font-semibold text-[#64615A] dark:border-[#292D2A] dark:bg-[#202422] dark:text-[#9C9990]">
                      <th className="px-3 py-2.5">Name</th>
                      <th className="px-3 py-2.5">Role / Event</th>
                      <th className="px-3 py-2.5">Email</th>
                      <th className="px-3 py-2.5">Phone</th>
                      <th className="px-3 py-2.5 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E0D8] dark:divide-[#292D2A]">
                    {draftContacts.map((draft, idx) => (
                      <tr key={idx}>
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={draft.name}
                            aria-label={`Contact name row ${idx + 1}`}
                            onChange={(e) =>
                              handleUpdateDraft(idx, 'name', e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] px-2 text-xs text-[#1A1916] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB]"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={draft.roleOrEvent}
                            aria-label={`Contact role row ${idx + 1}`}
                            onChange={(e) =>
                              handleUpdateDraft(idx, 'roleOrEvent', e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] px-2 text-xs text-[#1A1916] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB]"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <input
                            type="email"
                            value={draft.email}
                            aria-label={`Contact email row ${idx + 1}`}
                            onChange={(e) =>
                              handleUpdateDraft(idx, 'email', e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] px-2 font-mono text-xs text-[#1A1916] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB]"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={draft.phone}
                            aria-label={`Contact phone row ${idx + 1}`}
                            onChange={(e) =>
                              handleUpdateDraft(idx, 'phone', e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] px-2 font-mono text-xs text-[#1A1916] focus:border-[#1B4332] focus:outline-none dark:border-[#2C312E] dark:bg-[#121413] dark:text-[#F2F0EB]"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveDraft(idx)}
                            aria-label={`Remove contact row ${idx + 1}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#7A766E] hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:text-[#9C9990] dark:hover:bg-[#2C1616] dark:hover:text-[#F87171]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSavingDrafts}
                  onClick={handleCancelImport}
                  className="inline-flex h-9 items-center rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-medium text-[#1A1916] hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:bg-[#202422] dark:text-[#F2F0EB]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingDrafts || draftContacts.length === 0}
                  onClick={handleConfirmSaveDrafts}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {isSavingDrafts ? 'Saving…' : 'Confirm & Save Contacts'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Add Contact Form */}
        <form
          onSubmit={handleAddContact}
          className="rounded-2xl border border-[#E4E0D8] bg-white p-5 space-y-4 dark:border-[#292D2A] dark:bg-[#191C1A]"
        >
          <h2 className="text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
            Add Approved Contact (e.g. Event Coordinator)
          </h2>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sec-contact-name"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Contact Name
              </label>
              <input
                id="sec-contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Meera Nair"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="sec-contact-role"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Role or Event
              </label>
              <input
                id="sec-contact-role"
                type="text"
                required
                value={roleOrEvent}
                onChange={(e) => setRoleOrEvent(e.target.value)}
                placeholder="e.g. Tech Fest Coordinator"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="sec-contact-email"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Email
              </label>
              <input
                id="sec-contact-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="coordinator@college.edu"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="sec-contact-phone"
                className="mb-1 block text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]"
              >
                Phone Number
              </label>
              <input
                id="sec-contact-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#3D3B36] dark:text-[#D0CEC6]">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4 rounded border-[#DFDBD2] accent-[#1B4332] dark:accent-[#52B788]"
              />
              <span>Mark as Public (allow CampusGenie to share with students)</span>
            </label>

            <button
              type="submit"
              disabled={isAdding}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 text-xs font-medium text-white transition-colors hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAdding ? 'Saving…' : 'Add contact'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
          >
            {notice}
          </div>
        )}

        {/* Contacts List */}
        <section aria-label="Managed contacts" className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[#64615A] dark:text-[#9C9990]">
            Managed contacts ({contacts.length})
          </h2>

          {isLoading ? (
            <div className="rounded-2xl border border-[#E4E0D8] bg-white p-6 text-center text-xs text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]">
              Loading contacts…
            </div>
          ) : contacts.length === 0 ? (
            <div className="rounded-2xl border border-[#E4E0D8] bg-white p-6 text-center text-xs text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]">
              No public contacts configured yet.
            </div>
          ) : (
            <ul className="divide-y divide-[#E4E0D8] rounded-2xl border border-[#E4E0D8] bg-white dark:divide-[#292D2A] dark:border-[#292D2A] dark:bg-[#191C1A]">
              {contacts.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                        {c.name}
                      </span>
                      <span aria-hidden="true" className="text-[#9C9990]">
                        ·
                      </span>
                      <span className="text-xs text-[#64615A] dark:text-[#9C9990]">
                        {c.roleOrEvent}
                      </span>
                      <span aria-hidden="true" className="text-[#9C9990]">
                        ·
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          c.isPublic
                            ? 'text-[#1B4332] dark:text-[#74C69D]'
                            : 'text-[#64615A] dark:text-[#9C9990]'
                        }`}
                      >
                        {c.isPublic ? 'Public' : 'Private'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#4A4740] dark:text-[#B8B5AD]">
                      {c.email && <span>{c.email}</span>}
                      {c.phone && <span>{c.phone}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTogglePublic(c)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E0D8] px-3 text-xs font-medium text-[#3D3B36] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C312E] dark:text-[#D0CEC6] dark:hover:bg-[#232724]"
                    >
                      {c.isPublic ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Make Private</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Mark Public</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteContact(c.id)}
                      aria-label={`Delete contact ${c.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E0D8] text-[#7A766E] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:border-[#2C312E] dark:text-[#9C9990] dark:hover:bg-[#2C1616] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
