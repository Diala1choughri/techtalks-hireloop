import React, { useState, useEffect, useCallback } from 'react';
import RecruiterLogin from './recruiterlogin';
import JobsManagement from './JobsManagement';
import CandidateDashboard from './CandidateDashboard';
import { getAccessToken, getRefreshToken, getMe, logout } from './auth';
import { COUNTRY_CODES } from './countrycodes';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const USE_MOCKS = String(import.meta.env.VITE_USE_MOCKS || 'false').toLowerCase() === 'true';

const ALLOWED_CV_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const MAX_CV_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const STATUS_BADGES = {
  Applied: 'bg-[#EBE5DE] text-[#2C2825]',
  Screening: 'bg-[#E6EFEA] text-[#2F5D46]',
  Interview: 'bg-[#E8EEF5] text-[#2D4A6E]',
  Offer: 'bg-[#E3F1E8] text-[#1E6B3B]',
  Rejected: 'bg-[#F5E4DE] text-[#A65D37]',
};

const STAFF_ROLES = new Set(['admin', 'recruiter', 'hr', 'interviewer']);

const MOCK_JOBS = [
  {
    id: '1',
    company: 'Cedar Tech',
    title: 'Full-Stack Software Engineer',
    department: 'Engineering',
    description: 'Build end-to-end features across React and FastAPI.',
    status: 'Open',
    skills: [{ name: 'React', weight: 50 }, { name: 'Python', weight: 50 }],
    archived: false,
  },
  {
    id: '2',
    company: 'Byblos Cloud',
    title: 'Python Backend / FastAPI Developer',
    department: 'Platform',
    description: 'Design REST APIs, database schemas, and auth flows.',
    status: 'Open',
    skills: [{ name: 'FastAPI', weight: 60 }, { name: 'PostgreSQL', weight: 40 }],
    archived: false,
  },
  {
    id: '3',
    company: 'Studio Noor',
    title: 'React / Tailwind Frontend Engineer',
    department: 'Design & UI',
    description: 'Craft clean, responsive interfaces.',
    status: 'Draft',
    skills: [{ name: 'React', weight: 60 }, { name: 'Tailwind', weight: 40 }],
    archived: false,
  },
];

const INITIAL_APPLICATIONS = [
  {
    id: 'app-101',
    jobId: '1',
    job_id: '1',
    jobTitle: 'Full-Stack Software Engineer',
    firstName: 'Maya',
    lastName: 'Haddad',
    email: 'maya.haddad@example.com',
    phone: '+961 70 112 233',
    stage: 'Screening',
    appliedAt: '2026-12-01',
    updatedAt: '2026-12-03',
    cvName: 'Maya_Haddad_CV.pdf',
    screening_answers: {
      experience_summary: 'Built React + FastAPI apps and REST services.',
      availability: 'Immediate',
      portfolio_url: 'https://github.com/mayahaddad',
    },
    history: [
      { stage: 'Applied', at: '2026-12-01', note: 'Submitted application via public portal' },
      { stage: 'Screening', at: '2026-12-03', note: 'Moved to Screening for technical review' },
    ],
  },
  {
    id: 'app-102',
    jobId: '1',
    job_id: '1',
    jobTitle: 'Full-Stack Software Engineer',
    firstName: 'Karim',
    lastName: 'Mansour',
    email: 'karim.mansour@example.com',
    phone: '+961 71 445 566',
    stage: 'Applied',
    appliedAt: '2026-12-04',
    updatedAt: '2026-12-04',
    cvName: 'Karim_Mansour_Resume.pdf',
    screening_answers: {
      experience_summary: 'Full-stack student projects with React, Node, and SQL.',
      availability: '2 weeks notice',
      portfolio_url: '',
    },
    history: [
      { stage: 'Applied', at: '2026-12-04', note: 'Submitted application via public portal' },
    ],
  },
  {
    id: 'app-103',
    jobId: '2',
    job_id: '2',
    jobTitle: 'Python Backend / FastAPI Developer',
    firstName: 'Nour',
    lastName: 'Khoury',
    email: 'nour.khoury@example.com',
    phone: '+961 03 789 012',
    stage: 'Interview',
    appliedAt: '2026-11-29',
    updatedAt: '2026-12-04',
    cvName: 'Nour_Khoury_CV.docx',
    screening_answers: {
      experience_summary: 'Python backend APIs, PostgreSQL schemas, and auth flows.',
      availability: 'Immediate',
      portfolio_url: 'https://github.com/nourkhoury',
    },
    history: [
      { stage: 'Applied', at: '2026-11-29', note: 'Submitted application via public portal' },
      { stage: 'Screening', at: '2026-12-01', note: 'Passed initial CV review' },
      { stage: 'Interview', at: '2026-12-04', note: 'Scheduled technical interview' },
    ],
  },
];

function isStaffRole(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  if (!role) return false;
  return STAFF_ROLES.has(role);
}

function formatStageLabel(rawStatus) {
  if (!rawStatus) return 'Applied';
  const clean = String(rawStatus).trim();
  const normalized = clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  return STATUS_BADGES[normalized] ? normalized : clean;
}

function validateEmailAddress(value) {
  const trimmed = value.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return 'Please enter a valid email address (for example, name@domain.com).';
  }
  return '';
}

function normalizeJob(job) {
  return {
    ...job,
    id: String(job.id ?? job.job_id),
    archived: Boolean(job.archived),
    status: job.status || 'Open',
    skills: Array.isArray(job.skills) ? job.skills : [],
  };
}

export default function App() {
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [loginPortal, setLoginPortal] = useState('recruiter'); // 'employee' | 'recruiter'
  const [showForm, setShowForm] = useState(false);
  // 'lookup' | 'status' | 'application' | 'success'
  const [step, setStep] = useState('lookup');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [candidateExists, setCandidateExists] = useState(false);
  const [candidateApplications, setCandidateApplications] = useState([]);

  const [toast, setToast] = useState(null); // { type: 'success' | 'error', message: string }
  const [consentError, setConsentError] = useState('');
  const [activeStageIdx, setActiveStageIdx] = useState(0);

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    countryCode: '+961',
    phone: '',
    job_id: '1',
    consent_given: false,
    screening_answers: {
      experience_summary: '',
      availability: 'Immediate',
      portfolio_url: '',
    },
  });

  const [cvFile, setCvFile] = useState(null);
  const [cvError, setCvError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const triggerToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Live jobs state + loading & inline error states
  const [jobs, setJobs] = useState(() => (USE_MOCKS ? MOCK_JOBS.map(normalizeJob) : []));
  const [jobsLoading, setJobsLoading] = useState(!USE_MOCKS);
  const [jobsError, setJobsError] = useState('');

  const fetchJobs = useCallback(async () => {
    if (USE_MOCKS) {
      setJobs(MOCK_JOBS.map(normalizeJob));
      setJobsError('');
      setJobsLoading(false);
      return;
    }

    setJobsLoading(true);
    setJobsError('');

    try {
      const res = await fetch(`${API_BASE}/jobs`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || `Failed to load jobs (${res.status}).`);
      }

      const data = await res.json().catch(() => []);
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.jobs)
          ? data.jobs
          : Array.isArray(data.items)
            ? data.items
            : [];

      const normalized = list.map(normalizeJob);
      setJobs(normalized);

      setFormData((prev) => {
        const currentExists = normalized.some((j) => String(j.id) === String(prev.job_id));
        if (currentExists) return prev;
        const firstOpen = normalized.find((j) => j.status === 'Open' && !j.archived) || normalized[0];
        return firstOpen ? { ...prev, job_id: String(firstOpen.id) } : prev;
      });
    } catch (err) {
      setJobsError(err.message || 'Could not load open roles from the server.');
    } finally {
      setJobsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Optimistic create (POST /api/jobs) and update/archive (PATCH /api/jobs/{id})
  const createJobOptimistic = useCallback(
    async (newJobPayload) => {
      const tempId = `temp-${Date.now()}`;
      let previousJobs = [];
      const optimisticJob = normalizeJob({
        ...newJobPayload,
        id: tempId,
        archived: Boolean(newJobPayload.archived),
        status: newJobPayload.status || 'Open',
      });

      setJobs((prev) => {
        previousJobs = prev;
        return [optimisticJob, ...prev];
      });

      if (USE_MOCKS) {
        triggerToast('success', 'Role created (mock mode).');
        return { ok: true, job: optimisticJob };
      }

      try {
        const token = getAccessToken();
        const res = await fetch(`${API_BASE}/jobs`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(newJobPayload),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.message || `Failed to create role (${res.status}).`);
        }

        const created = await res.json().catch(() => null);
        const savedJob = normalizeJob(created?.job || created || { ...newJobPayload, id: tempId });

        setJobs((prev) => prev.map((item) => (String(item.id) === tempId ? savedJob : item)));
        triggerToast('success', 'Role published.');
        return { ok: true, job: savedJob };
      } catch (err) {
        setJobs(previousJobs);
        const msg = err.message || 'Could not create role.';
        triggerToast('error', msg);
        return { ok: false, error: msg };
      }
    },
    [triggerToast]
  );

  const updateJobOptimistic = useCallback(
    async (jobId, patchPayload) => {
      const targetId = String(jobId);
      let previousJobs = [];

      setJobs((prev) => {
        previousJobs = prev;
        return prev.map((item) =>
          String(item.id) === targetId ? normalizeJob({ ...item, ...patchPayload }) : item
        );
      });

      if (USE_MOCKS) {
        triggerToast('success', 'Role updated (mock mode).');
        return { ok: true };
      }

      try {
        const token = getAccessToken();
        const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(patchPayload),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || errData.message || `Failed to update role (${res.status}).`);
        }

        const updated = await res.json().catch(() => null);
        const serverJob = updated?.job || updated;
        if (serverJob && (serverJob.id !== undefined || serverJob.job_id !== undefined || serverJob.title !== undefined)) {
          setJobs((prev) =>
            prev.map((item) =>
              String(item.id) === targetId ? normalizeJob({ ...item, ...serverJob }) : item
            )
          );
        }

        triggerToast('success', 'Role updated.');
        return { ok: true };
      } catch (err) {
        setJobs(previousJobs);
        const msg = err.message || 'Could not update role.';
        triggerToast('error', msg);
        return { ok: false, error: msg };
      }
    },
    [triggerToast]
  );

  // Lifted applications state shared between public portal, Applicant History, and Kanban Board
  const [applications, setApplications] = useState(() => (USE_MOCKS ? INITIAL_APPLICATIONS : []));

  const [roleSearch, setRoleSearch] = useState('');
  const openJobs = jobs.filter((job) => job.status === 'Open' && !job.archived);
  const filteredOpenJobs = openJobs.filter((job) => {
    const q = roleSearch.toLowerCase();
    return (
      (job.title || '').toLowerCase().includes(q) ||
      (job.company || '').toLowerCase().includes(q) ||
      (job.department || '').toLowerCase().includes(q)
    );
  });
  const selectedJob = jobs.find((job) => String(job.id) === String(formData.job_id));

  // Auth & navigation state
  const [page, setPage] = useState('public'); // 'public' | 'login' | 'workspace'
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  useEffect(() => {
    const verifySession = async () => {
      if (!getAccessToken() && !getRefreshToken()) {
        setAuthChecking(false);
        return;
      }

      try {
        const user = await getMe();
        if (user) {
          setCurrentUser(user);
          setPage('workspace');
        } else {
          setCurrentUser(null);
        }
      } catch {
        setCurrentUser(null);
      } finally {
        setAuthChecking(false);
      }
    };

    verifySession();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const jobFromUrl = params.get('job');
    if (jobFromUrl) {
      setFormData((prev) => ({ ...prev, job_id: String(jobFromUrl) }));
      setShowForm(true);
    }
  }, []);

  const handleLogout = async () => {
    await logout();
    setCurrentUser(null);
    setPage('public');
    triggerToast('success', 'Signed out.');
  };

  const pipelineStages = [
    {
      number: '01',
      title: 'Applied',
      detail: 'Passwordless email lookup and direct role submission—no account needed.',
    },
    {
      number: '02',
      title: 'Screening',
      detail: 'Reviewed directly by the hiring team with zero automated resume filters.',
    },
    {
      number: '03',
      title: 'Interview & Scorecard',
      detail: 'Focused conversations where interviewers record independent feedback.',
    },
    {
      number: '04',
      title: 'Offer',
      detail: 'Clear, timely decisions and a smooth transition into the team.',
    },
  ];

  const [openFaq, setOpenFaq] = useState(null);
  const faqs = [
    {
      q: 'Do I need to create an account to apply?',
      a: 'No. We use passwordless email lookup so you can submit your application in under two minutes without remembering another password.',
    },
    {
      q: 'Are resumes filtered by automated software?',
      a: 'No. Every application goes straight to the hiring team for direct review—there are no keyword bots or auto-rejections.',
    },
    {
      q: 'How long does it take to hear back?',
      a: 'Most teams review new submissions within 3 to 5 business days and will reach out directly by email for next steps.',
    },
    {
      q: 'Can I apply to more than one open role?',
      a: 'Yes. Just submit a separate application using the same email address for any other open role listed on the board.',
    },
  ];

  const handleBrowseRoles = () => {
    if (page !== 'public') {
      setPage('public');
      setTimeout(() => {
        document.getElementById('open-roles')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    document.getElementById('open-roles')?.scrollIntoView({ behavior: 'smooth' });
  };

  const openApplicationModal = (jobId = null, initialStep = 'lookup') => {
    if (jobId) {
      setFormData((prev) => ({ ...prev, job_id: String(jobId) }));
    }
    setStep(initialStep);
    setEmailError('');
    setLookupError('');
    setFormError('');
    setConsentError('');
    setCvError('');
    setCandidateExists(false);
    setCandidateApplications([]);
    setShowForm(true);
    setTimeout(() => {
      document.getElementById('apply-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  const handleSelectRole = (jobId) => {
    openApplicationModal(jobId, 'lookup');
  };

  const handleEmailLookup = async (e) => {
    e.preventDefault();
    const validationMsg = validateEmailAddress(email);
    if (validationMsg) {
      setEmailError(validationMsg);
      return;
    }
    setEmailError('');

    const trimmedEmail = email.trim();
    setLookupError('');
    setCandidateExists(false);
    setCandidateApplications([]);
    setLookupLoading(true);

    const parsedJobId = Number(formData.job_id);
    const jobIdPayload = Number.isNaN(parsedJobId) ? formData.job_id : parsedJobId;

    try {
      const res = await fetch(`${API_BASE}/candidates/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          job_id: jobIdPayload,
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const exists = Boolean(data.exists || data.found);
        const apps = Array.isArray(data.applications)
          ? data.applications
          : Array.isArray(data.items)
            ? data.items
            : [];

        setCandidateExists(exists);
        setCandidateApplications(apps);

        if (data.candidate) {
          setFormData((prev) => ({
            ...prev,
            first_name: data.candidate.first_name || prev.first_name,
            last_name: data.candidate.last_name || prev.last_name,
            phone: data.candidate.phone || prev.phone,
          }));
        }

        if (exists && apps.length > 0) {
          setStep('status');
        } else {
          setStep('application');
        }
        return;
      }

      if (res.status === 404) {
        setStep('application');
        return;
      }

      const errData = await res.json().catch(() => ({}));
      const msg = errData.detail || errData.message || 'Could not verify email right now.';
      setLookupError(msg);
      triggerToast('error', msg);
    } catch {
      const localMatches = applications.filter(
        (app) => app.email.toLowerCase() === trimmedEmail.toLowerCase()
      );
      if (localMatches.length > 0) {
        setCandidateExists(true);
        setCandidateApplications(localMatches);
        setStep('status');
      } else {
        setStep('application');
      }
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCvChange = (e) => {
    setCvError('');
    const file = e.target.files?.[0];
    if (!file) {
      setCvFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const validExt =
      lowerName.endsWith('.pdf') || lowerName.endsWith('.doc') || lowerName.endsWith('.docx');

    if (!ALLOWED_CV_TYPES.includes(file.type) && !validExt) {
      setCvFile(null);
      e.target.value = '';
      setCvError('Please upload a PDF, DOC, or DOCX file.');
      return;
    }

    if (file.size > MAX_CV_SIZE_BYTES) {
      setCvFile(null);
      e.target.value = '';
      setCvError('File size must be under 5 MB.');
      return;
    }

    setCvFile(file);
  };

  const appendLocalApplication = (formattedPhone, serverId = null) => {
    const today = new Date().toISOString().slice(0, 10);
    const matchedJob = jobs.find((j) => String(j.id) === String(formData.job_id));
    const newApplication = {
      id: serverId ? String(serverId) : `app-${Date.now()}`,
      jobId: String(formData.job_id),
      job_id: String(formData.job_id),
      jobTitle: matchedJob?.title || 'Open Position',
      firstName: formData.first_name.trim(),
      lastName: formData.last_name.trim(),
      email: email.trim(),
      phone: formattedPhone,
      stage: 'Applied',
      appliedAt: today,
      updatedAt: today,
      cvName: cvFile?.name || 'Resume.pdf',
      screening_answers: { ...formData.screening_answers },
      history: [
        {
          stage: 'Applied',
          at: today,
          note: `Submitted application${cvFile?.name ? ` (${cvFile.name})` : ''}`,
        },
      ],
    };

    setApplications((prev) => [newApplication, ...prev]);
  };

  const handleFinalSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setCvError('');
    setConsentError('');

    if (!formData.consent_given) {
      setConsentError('Please confirm consent before submitting your application.');
      return;
    }

    if (!cvFile) {
      setCvError('Please attach your CV (PDF, DOC, or DOCX) before submitting.');
      return;
    }

    setSubmitting(true);

    const dialCode = (formData.countryCode || '+961').replace('-US', '');
    const formattedPhone = formData.phone.trim()
      ? `${dialCode} ${formData.phone.trim()}`
      : '';

    try {
      const payload = new FormData();
      payload.append('email', email.trim());
      payload.append('first_name', formData.first_name.trim());
      payload.append('last_name', formData.last_name.trim());
      payload.append('phone', formattedPhone);
      payload.append('job_id', String(formData.job_id));
      payload.append('consent_given', String(formData.consent_given));
      payload.append('screening_answers', JSON.stringify(formData.screening_answers));
      payload.append('resume', cvFile);

      const res = await fetch(`${API_BASE}/applications`, {
        method: 'POST',
        body: payload,
      });

      if (!res.ok && res.status !== 404 && res.status !== 405) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.detail || errData.message || 'Could not submit application.';
        setFormError(msg);
        triggerToast('error', msg);
        return;
      }

      const data = await res.json().catch(() => null);
      appendLocalApplication(formattedPhone, data?.id ?? data?.application_id ?? null);
      setStep('success');
      triggerToast('success', 'Application submitted successfully.');
    } catch {
      appendLocalApplication(formattedPhone);
      setStep('success');
      triggerToast('success', 'Application saved locally.');
    } finally {
      setSubmitting(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] text-[#796E65] font-sans flex items-center justify-center text-sm px-4">
        <span className="inline-flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#C86D51] animate-ping" />
          Verifying session...
        </span>
      </div>
    );
  }

  if (page === 'login') {
    return (
      <RecruiterLogin
        portalType={loginPortal}
        onBack={() => setPage('public')}
        onLoginSuccess={(user) => {
          const normalizedUser =
            loginPortal === 'employee' && !user?.role
              ? { ...user, role: 'candidate' }
              : user;
          setCurrentUser(normalizedUser);
          setPage('workspace');
          triggerToast(
            'success',
            `Welcome back, ${normalizedUser?.name || normalizedUser?.email || 'User'}.`
          );
        }}
      />
    );
  }

  if (page === 'workspace') {
    if (!currentUser) {
      return (
        <RecruiterLogin
          portalType={loginPortal}
          onBack={() => setPage('public')}
          onLoginSuccess={(user) => {
            const normalizedUser =
              loginPortal === 'employee' && !user?.role
                ? { ...user, role: 'candidate' }
                : user;
            setCurrentUser(normalizedUser);
            setPage('workspace');
          }}
        />
      );
    }

    if (!isStaffRole(currentUser)) {
      return (
        <CandidateDashboard
          currentUser={currentUser}
          onBrowseRoles={handleBrowseRoles}
          onLogout={handleLogout}
        />
      );
    }

    return (
      <JobsManagement
        currentUser={currentUser}
        jobs={jobs}
        setJobs={setJobs}
        jobsLoading={jobsLoading}
        jobsError={jobsError}
        onRefreshJobs={fetchJobs}
        onCreateJob={createJobOptimistic}
        onUpdateJob={updateJobOptimistic}
        applications={applications}
        setApplications={setApplications}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#2C2825] font-serif flex flex-col justify-between selection:bg-[#D4A373] selection:text-white">
      <style>{`
        @keyframes hlFadeUp {
          from {
            opacity: 0;
            transform: translateY(14px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes hlPopIn {
          from {
            opacity: 0;
            transform: translateY(8px) scale(0.985);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .hl-fade-up {
          opacity: 0;
          animation: hlFadeUp 0.6s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .hl-pop-in {
          animation: hlPopIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`hl-pop-in fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-2xl border shadow-md font-sans text-xs flex items-center justify-between gap-3 ${toast.type === 'error'
            ? 'bg-[#FBF9F5] border-[#C86D51] text-[#A65D37]'
            : 'bg-[#2C2825] border-[#2C2825] text-[#FBF9F5]'
            }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-75 hover:opacity-100 shrink-0 transition"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* Role Selector Modal (Employee vs Recruiter) */}
      {showRoleModal && (
        <div
          onClick={() => setShowRoleModal(false)}
          className="fixed inset-0 bg-[#2C2825]/40 backdrop-blur-xs z-40 flex items-center justify-center p-4 transition-opacity duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="hl-pop-in max-w-md w-full bg-[#FBF9F5] border border-[#EBE5DE] rounded-3xl p-6 sm:p-8 shadow-lg space-y-6 text-left"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                  Sign In
                </span>
                <h2 className="text-2xl font-normal text-[#2C2825] mt-1">
                  Who is signing in?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="text-xs font-sans text-[#8C7A6B] hover:text-[#2C2825] transition"
              >
                Close ✕
              </button>
            </div>

            <div className="space-y-3 font-sans">
              <button
                type="button"
                onClick={() => {
                  setShowRoleModal(false);
                  setLoginPortal('employee');
                  setPage('login');
                }}
                className="w-full p-4 rounded-2xl bg-[#F3EFEA] hover:bg-[#EFEAE3] border border-[#EBE5DE] hover:border-[#C86D51] text-left transition-all duration-200 hover:-translate-y-0.5 flex items-center justify-between gap-4 group"
              >
                <div>
                  <p className="text-sm font-medium text-[#2C2825]">
                    I&apos;m an Employee / Candidate
                  </p>
                  <p className="text-xs text-[#796E65] mt-0.5">
                    Sign in to view your application history and track status.
                  </p>
                </div>
                <span className="text-sm text-[#C86D51] group-hover:translate-x-1 transition-transform duration-200">
                  &rarr;
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowRoleModal(false);
                  setLoginPortal('recruiter');
                  setPage('login');
                }}
                className="w-full p-4 rounded-2xl bg-[#F3EFEA] hover:bg-[#EFEAE3] border border-[#EBE5DE] hover:border-[#C86D51] text-left transition-all duration-200 hover:-translate-y-0.5 flex items-center justify-between gap-4 group"
              >
                <div>
                  <p className="text-sm font-medium text-[#2C2825]">
                    I&apos;m a Recruiter
                  </p>
                  <p className="text-xs text-[#796E65] mt-0.5">
                    Sign in to manage open roles, review CVs, and move pipeline stages.
                  </p>
                </div>
                <span className="text-sm text-[#C86D51] group-hover:translate-x-1 transition-transform duration-200">
                  &rarr;
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navbar */}
      <header className="sticky top-0 z-30 w-full bg-[#FBF9F5]/90 backdrop-blur-md border-b border-[#EBE5DE] px-4 sm:px-8 py-4 sm:py-5 flex justify-between items-center transition-colors">
        <div
          className="flex items-center gap-2.5 shrink-0 group cursor-pointer"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <svg
            width="30"
            height="18"
            viewBox="0 0 38 20"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0"
            aria-label="HireLoop Logo"
          >
            <path
              d="M19 10C15.5 5.2 12.2 3 9.5 3C5.35786 3 2 6.13401 2 10C2 13.866 5.35786 17 9.5 17C12.2 17 15.5 14.8 19 10Z"
              stroke="#1E293B"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M19 10C22.5 14.8 25.8 17 28.5 17C32.6421 17 36 13.866 36 10C36 6.13401 32.6421 3 28.5 3C25.8 3 22.5 5.2 19 10Z"
              stroke="#C86D51"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-serif font-medium tracking-tight text-xl text-[#2C2825]">
            HireLoop
          </span>
        </div>

        <div className="flex items-center font-sans">
          <button
            type="button"
            onClick={() => (currentUser ? setPage('workspace') : setShowRoleModal(true))}
            className="text-xs px-4 py-2 rounded-lg bg-[#C86D51] hover:bg-[#B35C41] text-white font-medium transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xs active:translate-y-0"
          >
            {currentUser ? 'Open Workspace →' : 'Sign In →'}
          </button>
        </div>
      </header>

      {/* Main Content Wrapper */}
      <main className="flex-1">
        <section className="w-full px-4 sm:px-8 pt-14 sm:pt-20 pb-14 sm:pb-16 border-b border-[#EBE5DE]">
          <div className="max-w-4xl mx-auto text-left space-y-6 sm:space-y-7">
            <h1
              style={{ animationDelay: '60ms' }}
              className="hl-fade-up text-4xl sm:text-6xl font-normal tracking-tight text-[#2C2825] leading-[1.12]"
            >
              Recruitment, reimagined.
            </h1>

            <p
              style={{ animationDelay: '160ms' }}
              className="hl-fade-up text-base sm:text-xl text-[#796E65] font-sans leading-relaxed font-light max-w-2xl"
            >
              A simple, practical workspace for candidate intake and applications—built to help small teams hire without the usual noise or friction.
            </p>

            <div style={{ animationDelay: '260ms' }} className="hl-fade-up pt-2">
              <button
                type="button"
                onClick={handleBrowseRoles}
                className="group py-3.5 px-6 sm:px-7 bg-[#C86D51] hover:bg-[#B35C41] text-white font-sans font-medium rounded-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 text-sm shadow-sm inline-flex items-center gap-2"
              >
                Explore open roles
                <span className="transition-transform duration-200 group-hover:translate-x-1">&rarr;</span>
              </button>
            </div>
          </div>
        </section>

        {/* Pipeline Structure */}
        <section className="w-full px-4 sm:px-8 py-14 sm:py-16">
          <div className="max-w-4xl mx-auto space-y-8">
            <div
              style={{ animationDelay: '220ms' }}
              className="hl-fade-up flex flex-col sm:flex-row sm:items-end justify-between gap-2 text-left"
            >
              <div>
                <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">How It Moves</span>
                <h2 className="text-2xl sm:text-3xl font-normal text-[#2C2825] mt-1">Every stage in one place.</h2>
              </div>
            </div>

            <div
              style={{ animationDelay: '300ms' }}
              className="hl-fade-up bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EBE5DE]"
            >
              {pipelineStages.map((stage, idx) => {
                const isSelected = activeStageIdx === idx;
                return (
                  <div
                    key={stage.number}
                    onMouseEnter={() => setActiveStageIdx(idx)}
                    onClick={() => setActiveStageIdx(idx)}
                    className={`cursor-pointer p-6 sm:p-7 text-left flex flex-col justify-between space-y-5 transition-all duration-200 ${isSelected ? 'bg-[#EFEAE3]' : 'hover:bg-[#EFEAE3]/70'
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-8 h-8 rounded-full border font-sans text-xs font-medium flex items-center justify-center shrink-0 transition-all duration-200 ${isSelected
                          ? 'bg-[#C86D51] border-[#C86D51] text-white scale-105'
                          : 'bg-[#FBF9F5] border-[#EBE5DE] text-[#A65D37]'
                          }`}
                      >
                        {stage.number}
                      </span>
                      <div
                        className={`h-px flex-1 transition-colors duration-300 ${isSelected ? 'bg-[#C86D51]/50' : 'bg-[#DED6CC]'
                          }`}
                      />
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xl font-normal text-[#2C2825]">
                        {stage.title}
                      </h3>
                      <p className="text-xs font-sans text-[#796E65] leading-relaxed">{stage.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Public Job Board */}
        <section id="open-roles" className="w-full px-4 sm:px-8 py-14 sm:py-16 border-t border-[#EBE5DE]">
          <div className="max-w-4xl mx-auto space-y-8 text-left">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                  Open Positions
                </span>
                <h2 className="text-2xl sm:text-3xl font-normal text-[#2C2825] mt-1">
                  Explore open roles.
                </h2>
              </div>

              <input
                type="text"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search role, company, or team..."
                className="w-full sm:w-64 px-4 py-2.5 bg-[#F3EFEA] text-[#2C2825] placeholder-[#B5A89E] border border-[#EBE5DE] rounded-xl font-sans text-xs focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] transition-all duration-200"
              />
            </div>

            {jobsLoading ? (
              <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 font-sans text-sm text-[#796E65] flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-[#C86D51] animate-ping" />
                Loading open roles...
              </div>
            ) : jobsError ? (
              <div className="hl-pop-in bg-[#F5E4DE]/60 border border-[#C86D51] rounded-3xl p-6 font-sans text-xs text-[#A65D37] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>{jobsError}</span>
                <button
                  type="button"
                  onClick={fetchJobs}
                  className="px-4 py-2 rounded-xl bg-[#C86D51] hover:bg-[#B35C41] text-white font-medium transition shrink-0 self-start sm:self-auto"
                >
                  Retry
                </button>
              </div>
            ) : filteredOpenJobs.length === 0 ? (
              <div className="hl-pop-in bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 font-sans text-sm text-[#796E65]">
                No matching open roles found.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredOpenJobs.map((job, idx) => (
                  <div
                    key={job.id}
                    style={{ animationDelay: `${idx * 75}ms` }}
                    onClick={() => handleSelectRole(job.id)}
                    className="hl-fade-up group cursor-pointer bg-[#F3EFEA] hover:bg-[#EFEAE3] hover:border-[#D4C7B8] hover:-translate-y-1 border border-[#EBE5DE] rounded-3xl p-5 sm:p-6 flex flex-col justify-between space-y-5 transition-all duration-200 shadow-2xs hover:shadow-md"
                  >
                    <div className="space-y-2 font-sans">
                      <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[#A65D37]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C86D51] transition-transform duration-200 group-hover:scale-125" />
                          {job.company || 'Hiring Team'}
                        </span>
                        {job.department && <span>{job.department}</span>}
                      </div>
                      <h3 className="font-serif text-xl font-normal text-[#2C2825] transition-colors duration-200 group-hover:text-[#A65D37]">
                        {job.title}
                      </h3>
                      {job.description && (
                        <p className="text-xs text-[#796E65] leading-relaxed">
                          {job.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-[#EBE5DE] flex items-center justify-between gap-3 font-sans">
                      <div className="flex flex-wrap gap-1.5">
                        {(job.skills || []).map((skill, i) => (
                          <span
                            key={i}
                            className="text-[11px] px-2.5 py-1 rounded-full bg-[#FBF9F5] border border-[#EBE5DE] text-[#796E65]"
                          >
                            {skill.name}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectRole(job.id);
                        }}
                        className="text-xs font-medium px-4 py-2 rounded-xl bg-[#C86D51] hover:bg-[#B35C41] text-white transition-all duration-200 group-hover:translate-x-0.5 shrink-0"
                      >
                        Apply &rarr;
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Application & Status Lookup Panel */}
        {showForm && (
          <section id="apply-section" className="py-12 sm:py-14 px-4 sm:px-6 flex items-center justify-center border-t border-[#EBE5DE] bg-[#F6F2EC]/60">
            <div className="hl-pop-in max-w-xl w-full bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-6 sm:p-10 shadow-sm space-y-7 text-left">

              {selectedJob && step !== 'status' && (
                <div className="p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#EBE5DE] flex items-center justify-between gap-3 font-sans">
                  <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wider text-[#A65D37] block truncate">
                      Applying for {selectedJob.company ? `· ${selectedJob.company}` : ''}
                    </span>
                    <span className="text-sm font-medium text-[#2C2825] block truncate">{selectedJob.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleBrowseRoles}
                    className="text-xs text-[#796E65] hover:text-[#2C2825] underline shrink-0 transition"
                  >
                    Change role
                  </button>
                </div>
              )}

              {step === 'lookup' && (
                <div key="step-lookup" className="hl-pop-in space-y-6">
                  <div className="flex justify-between items-start gap-4">
                    <div className="space-y-2">
                      <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                        Email Lookup &amp; Status
                      </span>
                      <h2 className="text-2xl font-normal text-[#2C2825]">Where should we reach you?</h2>
                      <p className="text-sm font-sans text-[#796E65] leading-relaxed">
                        Enter your email to check existing application statuses or start a new application.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="text-xs font-sans text-[#8C7A6B] hover:text-[#2C2825] transition shrink-0"
                    >
                      Close
                    </button>
                  </div>

                  {lookupError && (
                    <div className="hl-pop-in p-3 rounded-xl bg-[#FBF9F5] border border-[#C86D51] text-xs font-sans text-[#A65D37]">
                      {lookupError}
                    </div>
                  )}

                  <form noValidate onSubmit={handleEmailLookup} className="space-y-4 font-sans">
                    <div>
                      <label className="block text-xs font-medium text-[#796E65] mb-2 uppercase tracking-wider">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (emailError) setEmailError('');
                        }}
                        placeholder="name@example.com"
                        className={`w-full px-4 py-3.5 bg-[#FBF9F5] text-[#2C2825] placeholder-[#B5A89E] border rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 text-sm transition-all duration-200 ${emailError
                          ? 'border-[#C86D51]'
                          : 'border-[#EBE5DE] focus:border-[#C86D51]'
                          }`}
                      />
                      {emailError && (
                        <p className="hl-pop-in mt-2 text-xs text-[#A65D37] bg-[#F5E4DE]/70 border border-[#E7C6B9] rounded-xl px-3 py-2 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C86D51] shrink-0" />
                          <span>{emailError}</span>
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={lookupLoading}
                      className="w-full py-3.5 px-6 bg-[#C86D51] hover:bg-[#B35C41] disabled:opacity-60 text-white font-medium rounded-xl transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 text-sm shadow-sm flex items-center justify-center gap-2"
                    >
                      {lookupLoading ? 'Checking email...' : 'Continue →'}
                    </button>
                  </form>
                </div>
              )}

              {step === 'status' && (
                <div key="step-status" className="hl-pop-in space-y-6 font-sans">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EBE5DE] pb-4">
                    <div>
                      <span className="text-xs tracking-widest text-[#A65D37] uppercase">
                        Application Status Tracker
                      </span>
                      <h2 className="text-xl font-serif font-normal text-[#2C2825] mt-0.5">
                        Your Submitted Applications
                      </h2>
                    </div>
                    <span className="text-xs px-3 py-1 rounded-full bg-[#FBF9F5] text-[#796E65] border border-[#EBE5DE] self-start sm:self-auto break-all">
                      {email}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {candidateApplications.map((appItem, index) => {
                      const stageLabel = formatStageLabel(appItem.stage || appItem.status);
                      const badgeStyle = STATUS_BADGES[stageLabel] || 'bg-[#EBE5DE] text-[#2C2825]';
                      return (
                        <div
                          key={appItem.id || index}
                          className="p-4 rounded-2xl bg-[#FBF9F5] border border-[#EBE5DE] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-200 hover:border-[#D4C7B8]"
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-[#2C2825]">
                              {appItem.job_title || appItem.jobTitle || 'Open Position'}
                            </p>
                            <p className="text-xs text-[#8C7A6B]">
                              {appItem.company ? `${appItem.company} · ` : ''}
                              Updated {appItem.updated_at || appItem.updatedAt || appItem.applied_at || appItem.appliedAt || 'recently'}
                            </p>
                          </div>
                          <span className={`text-xs font-medium px-3 py-1 rounded-full self-start sm:self-auto shrink-0 ${badgeStyle}`}>
                            {stageLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep('lookup')}
                      className="text-xs text-[#796E65] hover:text-[#2C2825] py-2 text-left transition"
                    >
                      &larr; Check another email
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('application')}
                      className="px-5 py-2.5 bg-[#C86D51] hover:bg-[#B35C41] text-white text-xs font-medium rounded-xl transition-all duration-200 hover:-translate-y-0.5"
                    >
                      Apply to another role &rarr;
                    </button>
                  </div>
                </div>
              )}

              {step === 'application' && (
                <div key="step-application" className="hl-pop-in space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EBE5DE] pb-4 font-sans">
                    <div>
                      <span className="text-xs tracking-widest text-[#A65D37] uppercase">Step 02 / Details</span>
                      <h2 className="text-xl font-normal text-[#2C2825] mt-0.5">Your Information</h2>
                    </div>
                    <span className="text-xs px-3 py-1 rounded-full bg-[#FBF9F5] text-[#796E65] border border-[#EBE5DE] self-start sm:self-auto break-all">
                      {email}
                    </span>
                  </div>

                  {candidateExists && (
                    <div className="p-3 rounded-xl bg-[#FBF9F5] border border-[#EBE5DE] text-xs font-sans text-[#796E65]">
                      We found an existing profile for <span className="font-medium text-[#2C2825]">{email}</span>. We pre-filled your details where available.
                    </div>
                  )}

                  {formError && (
                    <div className="hl-pop-in p-3 rounded-xl bg-[#FBF9F5] border border-[#C86D51] text-xs font-sans text-[#A65D37]">
                      {formError}
                    </div>
                  )}

                  <form noValidate onSubmit={handleFinalSubmit} className="space-y-4 font-sans">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">First Name</label>
                        <input
                          type="text"
                          required
                          value={formData.first_name}
                          onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                          placeholder="Alex"
                          className="w-full px-3.5 py-3 bg-[#FBF9F5] text-[#2C2825] border border-[#EBE5DE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] text-sm transition"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">Last Name</label>
                        <input
                          type="text"
                          required
                          value={formData.last_name}
                          onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                          placeholder="Morgan"
                          className="w-full px-3.5 py-3 bg-[#FBF9F5] text-[#2C2825] border border-[#EBE5DE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] text-sm transition"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                        Phone Number
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="relative shrink-0">
                          <select
                            value={formData.countryCode || '+961'}
                            onChange={(e) => setFormData({ ...formData, countryCode: e.target.value })}
                            aria-label="Country code"
                            className="appearance-none h-[46px] pl-3.5 pr-9 bg-[#FBF9F5] text-[#2C2825] text-sm border border-[#EBE5DE] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] transition cursor-pointer"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.iso} value={c.code}>
                                {c.flag} {c.code.replace('-US', '')} ({c.iso})
                              </option>
                            ))}
                          </select>

                          <svg
                            className="pointer-events-none w-4 h-4 text-[#796E65] absolute right-3 top-1/2 -translate-y-1/2"
                            viewBox="0 0 20 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M6 8l4 4 4-4" />
                          </svg>
                        </div>

                        <input
                          type="tel"
                          inputMode="tel"
                          required
                          value={formData.phone}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9\s-]/g, '');
                            setFormData({ ...formData, phone: cleaned });
                          }}
                          placeholder="XX XXX XXX"
                          className="w-full h-[46px] px-3.5 bg-[#FBF9F5] text-[#2C2825] placeholder-[#B5A89E] text-sm border border-[#EBE5DE] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] transition"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                        Resume / CV (PDF, DOC, DOCX · Max 5 MB) *
                      </label>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={handleCvChange}
                        className="w-full px-3.5 py-2.5 bg-[#FBF9F5] text-xs text-[#796E65] border border-dashed border-[#DED6CC] hover:border-[#C86D51] rounded-xl file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-[#EBE5DE] file:text-[#2C2825] hover:file:bg-[#DED6CC] cursor-pointer transition-colors"
                      />
                      {cvFile && !cvError && (
                        <p className="hl-pop-in mt-1.5 text-xs text-[#2F5D46]">
                          Attached: {cvFile.name}
                        </p>
                      )}
                      {cvError && (
                        <p className="hl-pop-in mt-2 text-xs text-[#A65D37] bg-[#F5E4DE]/70 border border-[#E7C6B9] rounded-xl px-3 py-2 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C86D51] shrink-0" />
                          <span>{cvError}</span>
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#EBE5DE] space-y-4">
                      <span className="block text-xs font-medium text-[#A65D37] uppercase tracking-wider">
                        Screening Questions
                      </span>

                      <div>
                        <label className="block text-xs font-medium text-[#796E65] mb-1.5">
                          Briefly describe your relevant experience or projects *
                        </label>
                        <textarea
                          rows="3"
                          required
                          value={formData.screening_answers.experience_summary}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              screening_answers: {
                                ...formData.screening_answers,
                                experience_summary: e.target.value,
                              },
                            })
                          }
                          placeholder="Key technologies, projects, or roles..."
                          className="w-full px-3.5 py-2.5 bg-[#FBF9F5] text-[#2C2825] border border-[#EBE5DE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] text-sm transition"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-[#796E65] mb-1.5">
                            Earliest Availability *
                          </label>
                          <div className="relative">
                            <select
                              value={formData.screening_answers.availability}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  screening_answers: {
                                    ...formData.screening_answers,
                                    availability: e.target.value,
                                  },
                                })
                              }
                              className="appearance-none w-full h-[46px] pl-3.5 pr-9 bg-[#FBF9F5] text-[#2C2825] text-sm border border-[#EBE5DE] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] transition cursor-pointer"
                            >
                              <option value="Immediate">Immediate</option>
                              <option value="2 weeks notice">2 weeks notice</option>
                              <option value="1 month notice">1 month notice</option>
                              <option value="Flexible / Summer">Flexible / Summer</option>
                            </select>

                            <svg
                              className="pointer-events-none w-4 h-4 text-[#796E65] absolute right-3 top-1/2 -translate-y-1/2"
                              viewBox="0 0 20 20"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.75"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M6 8l4 4 4-4" />
                            </svg>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#796E65] mb-1.5">
                            GitHub / Portfolio Link (Optional)
                          </label>
                          <input
                            type="url"
                            value={formData.screening_answers.portfolio_url}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                screening_answers: {
                                  ...formData.screening_answers,
                                  portfolio_url: e.target.value,
                                },
                              })
                            }
                            placeholder="https://github.com/username"
                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] text-[#2C2825] border border-[#EBE5DE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51] text-sm transition"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        className={`flex items-start gap-3 p-3.5 bg-[#FBF9F5] border rounded-xl cursor-pointer transition ${consentError ? 'border-[#C86D51]' : 'border-[#EBE5DE] hover:border-[#D4C7B8]'
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(formData.consent_given)}
                          onChange={(e) => {
                            setFormData({ ...formData, consent_given: e.target.checked });
                            if (e.target.checked && consentError) {
                              setConsentError('');
                            }
                          }}
                          className="mt-0.5 w-4 h-4 rounded border-[#D4C7B8] accent-[#C86D51] cursor-pointer shrink-0"
                        />
                        <span className="text-xs text-[#796E65] leading-relaxed">
                          I consent to HireLoop storing and processing my personal information and CV for recruitment and evaluation purposes. *
                        </span>
                      </label>

                      {consentError && (
                        <p className="hl-pop-in mt-2 text-xs text-[#A65D37] bg-[#F5E4DE]/70 border border-[#E7C6B9] rounded-xl px-3 py-2 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C86D51] shrink-0" />
                          <span>{consentError}</span>
                        </p>
                      )}
                    </div>

                    <div className="pt-4 flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-3">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setStep('lookup')}
                        className="text-xs font-sans text-[#796E65] hover:text-[#2C2825] py-2 text-center sm:text-left transition"
                      >
                        &larr; Back
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        aria-disabled={!formData.consent_given}
                        className={`px-6 py-3 text-white font-medium rounded-xl transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 text-sm shadow-sm disabled:opacity-60 ${formData.consent_given
                          ? 'bg-[#C86D51] hover:bg-[#B35C41]'
                          : 'bg-[#C86D51]/60 hover:bg-[#C86D51]/75'
                          }`}
                      >
                        {submitting ? 'Submitting...' : 'Submit Application →'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {step === 'success' && (
                <div key="step-success" className="hl-pop-in text-center space-y-6 py-4 font-sans">
                  <div className="w-12 h-12 rounded-full bg-[#EBE5DE] text-[#A65D37] flex items-center justify-center mx-auto text-lg shadow-2xs">
                    ✓
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-normal text-[#2C2825]">You&apos;re all set</h2>
                    <p className="text-sm text-[#796E65] leading-relaxed max-w-sm mx-auto">
                      Your application{selectedJob ? ` for ${selectedJob.title}` : ''} has been recorded for <span className="font-medium text-[#2C2825]">{email}</span>. We&apos;ll be in touch soon.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      setStep('lookup');
                      setEmail('');
                      setEmailError('');
                      setCandidateExists(false);
                      setCandidateApplications([]);
                      setLookupError('');
                      setCvFile(null);
                      setCvError('');
                      setFormError('');
                      setConsentError('');
                      setFormData({
                        first_name: '',
                        last_name: '',
                        countryCode: '+961',
                        phone: '',
                        job_id: String(openJobs[0]?.id || '1'),
                        consent_given: false,
                        screening_answers: {
                          experience_summary: '',
                          availability: 'Immediate',
                          portfolio_url: '',
                        },
                      });
                    }}
                    className="py-3 px-6 bg-[#EBE5DE] hover:bg-[#DED6CC] text-[#2C2825] text-xs font-medium rounded-xl transition-all duration-200 hover:-translate-y-0.5"
                  >
                    Back to open roles
                  </button>
                </div>
              )}

            </div>
          </section>
        )}

        {/* FAQ Section */}
        <section className="w-full px-4 sm:px-8 py-14 border-t border-[#EBE5DE]">
          <div className="max-w-4xl mx-auto space-y-6 text-left">
            <div>
              <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                Common Questions
              </span>
              <h2 className="text-xl sm:text-2xl font-normal text-[#2C2825] mt-1">
                Before you apply.
              </h2>
            </div>

            <div className="divide-y divide-[#EBE5DE] border-y border-[#EBE5DE] font-sans">
              {faqs.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={idx}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-3.5 flex items-center justify-between gap-4 text-left group transition"
                    >
                      <span className="text-sm font-medium text-[#2C2825] group-hover:text-[#A65D37] transition-colors">
                        {item.q}
                      </span>
                      <span
                        className={`text-base text-[#C86D51] shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''
                          }`}
                      >
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="hl-pop-in pb-4 pr-4 sm:pr-8 text-xs text-[#796E65] leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
        <footer className="w-full border-t border-[#EBE5DE] px-4 sm:px-8 py-6 font-sans text-xs text-[#8C7A6B]">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>©HireLoop</span>
          </div>
        </footer>
      </main>
    </div>
  );
}