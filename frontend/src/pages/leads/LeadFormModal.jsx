import { useState, useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import api from '../../services/api.js';
import { rules } from '../../utils/validation.js';
import PhoneInput from '../../components/ui/PhoneInput.jsx';
import SearchSelect from '../../components/ui/SearchSelect.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const EMPTY = {
  // Step 1 — Basic Info
  salutation:   'Mr',
  fullName:     '',
  phone:        '',
  altPhone:     '',
  brideGroom:   '',
  brideName:    '',
  groomName:    '',
  customerType: '',
  gender:       '',
  religion:     '',
  visitedDate:  new Date().toISOString().slice(0, 10),
  marriageDate: '',
  dnf:          false,

  // Step 2 — Location & Source
  branchId:     '',
  location:     '',
  area:         '',
  pincode:      '',
  address:      '',
  channel:      '',          // Source: OUTDOOR / INSTORE; empty → backend uses the lead source's default
  sourceId:     '',          // Lead Source master
  marketingChannel: '',      // Channel master
  email:        '',

  // Step 3 — Assignment
  ownerId:      '',          // Owner / employee: staff of the branch chosen in step 2
  assignedToId: '',
  referredBy:   '',
  priority:     'MEDIUM',
  statusId:     '',
  wonLossStatus: 'PENDING',
  followUpDate: '',
  dueDate:      new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  expectedWeight: '',
  expectedAmount: '',
  response:     '',
  notes:        '',
  sentiment:    'NEUTRAL',
  tagNames:     [],
};

const STEPS = [
  { number: 1, label: 'Basic Info' },
  { number: 2, label: 'Location & Source' },
  { number: 3, label: 'Assignment' },
];

export default function LeadFormModal({ open, onClose, initial, onSave, lookups }) {
  const [step, setStep]     = useState(1);
  const [form, setForm]     = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [contacts, setContacts] = useState([]);
  const { user } = useAuth();
  // The Instore page passes { channel: 'INSTORE' } for a new lead, so only a saved lead (with an id) is an edit
  const isEdit = !!initial?.id;

  useEffect(() => {
    if (open) {
      setStep(1);
      setError('');
      setFieldErrors({});
      if (initial) {
        setForm({
          ...EMPTY,
          salutation:    initial.salutation    || 'Mr',
          fullName:      [initial.firstName, initial.lastName].filter(Boolean).join(' '),
          phone:         initial.phone         || '',
          altPhone:      initial.altPhone      || '',
          brideGroom:    initial.brideGroom    || '',
    brideName:     initial.brideName     || '',
    groomName:     initial.groomName     || '',
          customerType:  initial.customerType  || '',
          gender:        initial.gender        || '',
          religion:      initial.religion      || '',
          visitedDate:   initial.visitedDate ? String(initial.visitedDate).slice(0, 10) : '',
          marriageDate:  initial.marriageDate ? String(initial.marriageDate).slice(0, 10) : '',
          dnf:           initial.dnf           || false,
          branchId:      initial.branchId      || '',
          sourceId:      initial.sourceId      || '',
          area:          initial.area          || '',
          location:      initial.location      || '',
          pincode:       initial.pincode       || '',
          address:       initial.address       || '',
          channel:       initial.channel       || '',
          marketingChannel: initial.marketingChannel || '',
          email:         initial.email         || '',
          ownerId:       initial.ownerId       || '',
          assignedToId:  initial.assignedToId  || '',
          referredBy:    initial.referredBy    || '',
          priority:      initial.priority      || 'MEDIUM',
          statusId:      initial.statusId      || '',
          wonLossStatus: initial.wonLossStatus || 'PENDING',
          followUpDate:  initial.followUpDate ? String(initial.followUpDate).slice(0, 10) : '',
          dueDate:       initial.dueDate ? String(initial.dueDate).slice(0, 10) : EMPTY.dueDate,
          expectedWeight: initial.expectedWeight ?? '',
          expectedAmount: initial.expectedAmount ?? '',
          response:      initial.response      || '',
          notes:         initial.notes         || '',
          sentiment:     initial.sentiment     || 'NEUTRAL',
          tagNames:      initial.tags?.map((t) => t.name) || [],
        });
      } else {
        setForm(EMPTY);
      }
    }
  }, [open, initial]);

  // Load existing customers the first time "Select Existing Customer" is switched on
  useEffect(() => {
    if (open && form.selectExisting && contacts.length === 0) {
      api.get('/contacts', { params: { limit: 100 } })
        .then((r) => setContacts(r.data.data || []))
        .catch(() => setError('Could not load existing customers'));
    }
  }, [open, form.selectExisting, contacts.length]);

  // Warn as soon as a typed number already belongs to another lead (the server refuses it too)
  const [dupPhone, setDupPhone] = useState({});
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      for (const k of ['phone', 'altPhone']) {
        const v = form[k];
        if (!v || rules.mobile(v, { required: false })) { setDupPhone((d) => ({ ...d, [k]: undefined })); continue; }
        api.get('/leads/check-phone', { params: { phone: v, excludeId: initial?.id || undefined } })
          .then((r) => setDupPhone((d) => ({ ...d, [k]: r.data.taken ? r.data.message : undefined })))
          .catch(() => {});
      }
    }, 400);
    return () => clearTimeout(t);
  }, [open, form.phone, form.altPhone, initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const pickContact = (id) => {
    const c = contacts.find((x) => x.id === id);
    if (!c) return;
    setForm((f) => ({
      ...f,
      contactId: id,
      fullName:  `${c.firstName} ${c.lastName}`.trim(),
      phone:     c.phone || '',
      email:     c.email || '',
    }));
  };

  // Editing a field clears its error message
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const err = (k) => fieldErrors[k];
  const setE = (k) => (e) => set(k, e.target.value);

  // Per-step validation; returns { field: message } for fields that fail
  const validateStep = (n) => {
    const e = {};
    const add = (k, msg) => { if (msg) e[k] = msg; };
    if (n === 1) {
      add('fullName', rules.name(form.fullName));
      add('phone',    rules.mobile(form.phone));
      add('altPhone', rules.mobile(form.altPhone, { required: false, label: 'Alternate phone' }));
      if (!e.phone && dupPhone.phone) e.phone = dupPhone.phone;
      if (!e.altPhone && dupPhone.altPhone) e.altPhone = dupPhone.altPhone;
      if (!e.altPhone && form.altPhone && form.altPhone === form.phone) {
        e.altPhone = 'Alternate phone must be different from the mobile number';
      }
      if (!form.dnf && form.marriageDate && form.visitedDate && form.marriageDate < form.visitedDate && !isEdit) {
        e.marriageDate = 'Marriage date cannot be before the visited date';
      }
    }
    if (n === 2) {
      add('pincode', rules.pincode(form.pincode));
      add('email',   rules.email(form.email));
    }
    if (n === 3) {
      if (!form.branchId) e.ownerId = 'Select the branch in step 2 first';
      else if (!form.ownerId) e.ownerId = 'Select the owner / employee';
      add('expectedWeight', rules.nonNegative(form.expectedWeight, 'Weight'));
      add('expectedAmount', rules.nonNegative(form.expectedAmount, 'Expected amount'));
      if (form.followUpDate && form.dueDate && form.followUpDate > form.dueDate) {
        e.followUpDate = 'Follow-up date should be on or before the due date';
      }
    }
    return e;
  };

  const checkStep = (n) => {
    const e = validateStep(n);
    setFieldErrors(e);
    if (Object.keys(e).length) { setError('Please fix the highlighted fields.'); return false; }
    setError('');
    return true;
  };

  const handleNext = () => { if (checkStep(step)) setStep((s) => s + 1); };

  const handleBack = () => { setError(''); setFieldErrors({}); setStep((s) => s - 1); };

  const handleCreate = async () => {
    // Re-check every step in case an earlier one was changed after moving on
    for (const n of [1, 2, 3]) {
      if (!checkStep(n)) { setStep(n); return; }
    }
    setError(''); setSaving(true);
    try {
      // The form has one "Full Name" box: first word → first name, the rest → last name
      const [firstName, ...rest] = form.fullName.trim().split(/\s+/);
      await onSave({
        firstName,
        lastName:     rest.join(' '),
        phone:        form.phone || null,
        altPhone:     form.altPhone || null,
        area:         form.area.trim() || null,
        location:     form.location.trim() || null,
        pincode:      form.pincode.trim() || null,
        address:      form.address.trim() || null,
        channel:      form.channel || undefined,
        marketingChannel: form.marketingChannel || null,
        referredBy:   form.referredBy.trim() || null,
        brideGroom:   form.brideGroom   || null,
      brideName:    ['Bride', 'Both'].includes(form.brideGroom) ? form.brideName.trim() || null : null,
      groomName:    ['Groom', 'Both'].includes(form.brideGroom) ? form.groomName.trim() || null : null,
        gender:       form.gender       || null,
        religion:     form.religion     || null,
        customerType: form.customerType || null,
        visitedDate:  form.visitedDate  || null,
        followUpDate: form.followUpDate || null,
        email:        form.email.trim() || null,
        sourceId:     form.sourceId   || null,
        statusId:     form.statusId   || null,
        branchId:     form.branchId   || null,
        ownerId:      form.ownerId || null,
        assignedToId: form.assignedToId || null,
        sentiment:    form.sentiment,
        dueDate:      form.dueDate    || null,
        priority:     form.priority,
        dnf:          form.dnf,
        marriageDate: form.dnf ? null : (form.marriageDate || null),
        expectedWeight: form.expectedWeight === '' ? null : form.expectedWeight,
        expectedAmount: form.expectedAmount === '' ? null : form.expectedAmount,
        rating:       null,
        tagNames:     form.tagNames,
        // Gender, religion, etc. now have their own columns. Response has none, so on create it is kept in notes.
        notes: isEdit ? (form.notes.trim() || null) : [
          form.response.trim() && `Response: ${form.response.trim()}`,
          form.notes.trim(),
        ].filter(Boolean).join(' | ') || null,
      });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save lead');
    } finally { setSaving(false); }
  };

  const { sources = [], statuses = [], branches = [], staff = [], areas = [], locations = [], channels = [] } = lookups;
  const active = (list) => list.filter((x) => x.isActive !== false);
  // Owners: active staff of the chosen branch (a saved owner stays listed so editing doesn't drop it)
  const owners = form.branchId
    ? staff.filter((s) => (s.isActive !== false && s.branchId === form.branchId) || s.id === form.ownerId)
    : [];

  // Changing the branch clears an owner from another branch; the current user is suggested when they work there
  const pickBranch = (branchId) => {
    setForm((f) => {
      const keep = staff.find((s) => s.id === f.ownerId && s.branchId === branchId);
      const me = !f.ownerId || !keep ? staff.find((s) => s.id === user?.id && s.branchId === branchId && s.isActive !== false) : null;
      return { ...f, branchId, ownerId: keep ? f.ownerId : me?.id || '' };
    });
    setFieldErrors((e) => (e.ownerId ? { ...e, ownerId: undefined } : e));
  };

  // Picking a lead source pre-selects its default Outdoor/Instore source; the user can still change it
  const pickSource = (id) => {
    const s = sources.find((x) => x.id === id);
    setForm((f) => ({ ...f, sourceId: id, channel: s?.defaultChannel || f.channel }));
  };

  // Picking an area fills its pincode when the pincode box is still empty
  const pickArea = (name) => {
    const a = areas.find((x) => x.name === name);
    setForm((f) => ({ ...f, area: name, pincode: f.pincode || a?.pincode || '' }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[92vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4">
          <h2 className="text-xl font-bold text-gray-900">{isEdit ? 'Edit Lead' : initial?.channel === 'INSTORE' ? 'New Instore Lead' : 'New Lead'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step indicator */}
        <div className="px-6 pb-4">
          <div className="flex items-center gap-0">
            {STEPS.map((s, i) => {
              const done    = step > s.number;
              const active  = step === s.number;
              return (
                <div key={s.number} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center gap-1">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${
                      done   ? 'bg-brand-600 text-white' :
                      active ? 'border-2 border-brand-500 text-brand-500' :
                               'border-2 border-gray-300 text-gray-400'
                    }`}>
                      {done ? <Check className="w-4 h-4" /> : s.number}
                    </div>
                    <span className={`text-xs font-medium ${active ? 'text-brand-500' : done ? 'text-gray-600' : 'text-gray-400'}`}>
                      {s.label}
                    </span>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div className={`flex-1 h-0.5 mb-5 mx-2 ${done ? 'bg-brand-500' : 'bg-gray-200'}`} />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 pb-2">
          {error && <div className="mb-4 bg-red-50 text-red-600 text-sm rounded-lg px-4 py-3 border border-red-200">{error}</div>}

          {/* ── Step 1: Basic Info ───────────────────── */}
          {step === 1 && (
            <div className="space-y-4">
              {/* Select Existing Customer toggle */}
              <div className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">Select Existing Customer</p>
                  <p className="text-xs text-gray-500">Toggle ON to select an existing customer and create a lead</p>
                </div>
                <button
                  type="button"
                  onClick={() => set('selectExisting', !form.selectExisting)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.selectExisting ? 'bg-brand-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${form.selectExisting ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              {form.selectExisting && (
                <Field label="EXISTING CUSTOMER">
                  <select value={form.contactId || ''} onChange={(e) => pickContact(e.target.value)} className={INPUT}>
                    <option value="">Select a customer…</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName}{c.phone ? ` (${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              <div className="grid grid-cols-2 gap-4">
                <Field label="CUSTOMER NAME *" error={err('fullName')}>
                  <div className="flex gap-2">
                    <select value={form.salutation} onChange={setE('salutation')} className={`${INPUT_BASE} w-24 shrink-0`}>
                      <option>Mr</option><option>Mrs</option><option>Ms</option><option>Dr</option>
                    </select>
                    <input value={form.fullName} onChange={setE('fullName')}
                      className={`${INPUT_BASE} flex-1 min-w-0`} placeholder="Full Name" required />
                  </div>
                </Field>

                <Field label="MOBILE NUMBER *" error={err('phone') || dupPhone.phone}>
                  <PhoneInput value={form.phone} onChange={(v) => set('phone', v)} invalid={!!err('phone')} />
                </Field>

                <Field label="ALTERNATE PHONE" error={err('altPhone') || dupPhone.altPhone}>
                  <PhoneInput value={form.altPhone} onChange={(v) => set('altPhone', v)} invalid={!!err('altPhone')} placeholder="Alternate phone" />
                </Field>

                <Field label="BRIDE / GROOM">
                  <select value={form.brideGroom} onChange={setE('brideGroom')} className={INPUT}>
                    <option value="">Select Option</option>
                    <option>Bride</option><option>Groom</option><option>Both</option><option>Other</option>
                  </select>
                </Field>

                {['Bride', 'Both'].includes(form.brideGroom) && (
                  <Field label="BRIDE NAME">
                    <input value={form.brideName} onChange={setE('brideName')} maxLength={120} placeholder="Enter bride's name" className={INPUT} />
                  </Field>
                )}
                {['Groom', 'Both'].includes(form.brideGroom) && (
                  <Field label="GROOM NAME">
                    <input value={form.groomName} onChange={setE('groomName')} maxLength={120} placeholder="Enter groom's name" className={INPUT} />
                  </Field>
                )}

                <Field label="TYPE">
                  <select value={form.customerType} onChange={setE('customerType')} className={INPUT}>
                    <option value="">Select Type</option>
                    <option>New</option><option>Returning</option><option>VIP</option><option>Wholesale</option>
                  </select>
                </Field>

                <Field label="GENDER">
                  <select value={form.gender} onChange={setE('gender')} className={INPUT}>
                    <option value="">Select Gender</option>
                    <option>Male</option><option>Female</option><option>Other</option>
                  </select>
                </Field>

                <Field label="RELIGION">
                  <select value={form.religion} onChange={setE('religion')} className={INPUT}>
                    <option value="">Select Religion</option>
                    <option>Hindu</option><option>Muslim</option><option>Christian</option>
                    <option>Sikh</option><option>Jain</option><option>Other</option>
                  </select>
                </Field>

                <Field label="VISITED DATE">
                  <input type="date" value={form.visitedDate} onChange={setE('visitedDate')} className={INPUT} />
                </Field>

                <Field label="MARRIAGE DATE" error={err('marriageDate')}>
                  <input type="date" value={form.marriageDate} onChange={setE('marriageDate')}
                    className={INPUT} disabled={form.dnf} />
                </Field>

                <Field label=" ">
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => set('dnf', !form.dnf)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.dnf ? 'bg-brand-500' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${form.dnf ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                    <div>
                      <p className="text-sm font-medium text-gray-700">Date Not Fixed (DNF)</p>
                      <p className="text-xs text-gray-400">Toggle ON to disable the marriage date field</p>
                    </div>
                  </div>
                </Field>
              </div>
            </div>
          )}

          {/* ── Step 2: Location & Source ────────────── */}
          {step === 2 && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="BRANCH">
                <select value={form.branchId} onChange={(e) => pickBranch(e.target.value)} className={INPUT}>
                  <option value="">Select Branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>

              <Field label="LOCATION">
                <MasterSelect value={form.location} onChange={(v) => set('location', v)}
                  options={active(locations)} placeholder="Select Location" />
              </Field>

              <Field label="AREA">
                <MasterSelect value={form.area} onChange={pickArea}
                  options={active(areas)} placeholder="Select Area" />
              </Field>

              <Field label="PINCODE" error={err('pincode')}>
                <input value={form.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} className={INPUT}
                  placeholder="e.g. 673638" inputMode="numeric" maxLength={6} />
              </Field>

              <Field label="ADDRESS" className="col-span-2">
                <textarea value={form.address} onChange={setE('address')} rows={2}
                  className={`${INPUT} resize-none`} placeholder="House name, street, landmark…" />
              </Field>

              <Field label="SOURCE">
                <select value={form.channel} onChange={setE('channel')} className={INPUT}>
                  <option value="">Select Source</option>
                  <option value="OUTDOOR">Outdoor</option>
                  <option value="INSTORE">Instore</option>
                </select>
              </Field>

              <Field label="LEAD SOURCE">
                <select value={form.sourceId} onChange={(e) => pickSource(e.target.value)} className={INPUT}>
                  <option value="">Select Lead Source</option>
                  {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>

              <Field label="CHANNEL">
                <MasterSelect value={form.marketingChannel} onChange={(v) => set('marketingChannel', v)}
                  options={active(channels)} placeholder="Select Channel" />
              </Field>

              <Field label="REFERRAL">
                <input value={form.referredBy} onChange={setE('referredBy')} className={INPUT} placeholder="Referred by (name / phone)" />
              </Field>

              <Field label="EMAIL" error={err('email')}>
                <input type="email" value={form.email} onChange={setE('email')} className={INPUT} placeholder="email@example.com" />
              </Field>
            </div>
          )}

          {/* ── Step 3: Assignment ───────────────────── */}
          {step === 3 && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="OWNER / EMPLOYEE *" error={err('ownerId')}>
                <select value={form.ownerId} onChange={setE('ownerId')} className={INPUT} disabled={!form.branchId}>
                  <option value="">{!form.branchId ? 'Select Branch First (Step 2)' : owners.length ? 'Select Owner / Employee' : 'No staff at this branch'}</option>
                  {owners.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>

              <Field label="ASSIGNED EMPLOYEE">
                <select value={form.assignedToId} onChange={setE('assignedToId')} className={INPUT}>
                  <option value="">Select Assigned Employee</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>

              <Field label="PRIORITY">
                <select value={form.priority} onChange={setE('priority')} className={INPUT}>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </Field>

              <Field label="WON/LOSS STATUS">
                <select value={form.wonLossStatus} onChange={setE('wonLossStatus')} className={INPUT}>
                  <option value="PENDING">Pending</option>
                  <option value="WON">Won</option>
                  <option value="LOST">Lost</option>
                </select>
              </Field>

              <Field label="LEAD STATUS">
                <select value={form.statusId} onChange={setE('statusId')} className={INPUT}>
                  <option value="">Select Lead Status</option>
                  {statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>

              <Field label="FOLLOW UP DATE" error={err('followUpDate')}>
                <input type="date" value={form.followUpDate} onChange={setE('followUpDate')} className={INPUT} />
              </Field>

              <Field label="DUE DATE">
                <input type="date" value={form.dueDate} onChange={setE('dueDate')} className={INPUT} />
              </Field>

              <Field label="WEIGHT (GRAMS)" error={err('expectedWeight')}>
                <input type="number" value={form.expectedWeight} onChange={setE('expectedWeight')}
                  className={INPUT} placeholder="e.g. 22.5" step="0.1" min="0" />
              </Field>

              <Field label="EXPECTED AMOUNT" error={err('expectedAmount')}>
                <input type="number" value={form.expectedAmount} onChange={setE('expectedAmount')}
                  className={INPUT} placeholder="e.g. 50000" min="0" />
              </Field>

              <Field label="RESPONSE" className="col-span-2">
                <input value={form.response} onChange={setE('response')} className={INPUT} placeholder="Customer response / remarks" />
              </Field>

              <Field label="NOTES" className="col-span-2">
                <textarea value={form.notes} onChange={setE('notes')} rows={3}
                  className={`${INPUT} resize-none`} placeholder="Internal notes..." />
              </Field>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 mt-2">
          <button
            onClick={step === 1 ? onClose : handleBack}
            className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 px-4 py-2 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          <span className="text-sm text-gray-400">Step {step} of {STEPS.length}</span>

          {step < STEPS.length ? (
            <button
              onClick={handleNext}
              className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors"
            >
              Next Step
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleCreate}
              disabled={saving}
              className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving…' : 'Create Lead'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, className = '', error }) {
  return (
    <div className={className}>
      <label className="block text-xs font-semibold text-gray-500 tracking-wide mb-1.5 uppercase">{label}</label>
      <div className={error ? '[&_input]:border-red-400 [&_select]:border-red-400 [&_textarea]:border-red-400' : ''}>
        {children}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

// Dropdown filled from a master list (by name). Falls back to a text box when the master is empty,
// and keeps a saved value visible even if it was later removed from the master.
function MasterSelect({ value, onChange, options, placeholder }) {
  if (options.length === 0) {
    return <input value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} placeholder={placeholder} />;
  }
  const opts = options.map((o) => ({ value: o.name, label: o.name, hint: o.pincode || undefined }));
  if (value && !opts.some((o) => o.value === value)) opts.unshift({ value, label: value });
  return <SearchSelect value={value} onChange={onChange} options={opts} placeholder={placeholder} className={INPUT} ariaLabel={placeholder} />;
}

// INPUT_BASE has no width so it can be combined with fixed/flex widths; INPUT is full width
const INPUT_BASE = 'rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white';
const INPUT = `w-full ${INPUT_BASE}`;
