import React, { useState, useEffect, useCallback } from 'react';
import { authFetch, getAccessToken } from './auth';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/+$/, '');

const PIPELINE_STEPS = [
    { id: 'Applied', label: 'Applied', number: '01' },
    { id: 'Screening', label: 'Screening', number: '02' },
    { id: 'Interview', label: 'Interview', number: '03' },
    { id: 'Offer', label: 'Offer', number: '04' },
];

function normalizeStage(raw) {
    const val = String(raw || 'Applied').trim().toLowerCase();
    if (val === 'screening') return 'Screening';
    if (val === 'interview') return 'Interview';
    if (val === 'offer') return 'Offer';
    if (val === 'hired') return 'Offer';
    if (val === 'rejected') return 'Rejected';
    return 'Applied';
}

function mapApplicationItem(item, idx) {
    const normalizedStage = normalizeStage(item.stage ?? item.status);
    const rawHistory = Array.isArray(item.history)
        ? item.history
        : Array.isArray(item.stage_history)
            ? item.stage_history
            : null;

    const history = rawHistory
        ? rawHistory.map((entry) => ({
            stage: normalizeStage(entry.stage ?? entry.to_stage ?? entry.status),
            date: entry.date || entry.changed_at || entry.created_at || 'Recorded',
            note: entry.note || entry.reason || 'Stage updated in recruiting pipeline.',
        }))
        : [
            {
                stage: normalizedStage,
                date: item.updated_at || item.updatedAt || 'Latest update',
                note: 'Current application status synced from pipeline.',
            },
        ];

    return {
        id: String(item.application_id ?? item.id ?? idx),
        jobTitle: item.job_title || item.jobTitle || 'Open Role',
        department: item.department || 'General',
        location: item.location || 'Remote / Hybrid',
        stage: normalizedStage,
        appliedAt: item.applied_at || item.appliedAt || 'Recently',
        updatedAt: item.updated_at || item.updatedAt || 'Recently',
        cvName: item.cv_name || item.cvName || 'Resume.pdf',
        history,
    };
}

export default function CandidateDashboard({
    currentUser,
    onBrowseRoles,
    onLogout,
}) {
    const [applications, setApplications] = useState([]);
    const [filter, setFilter] = useState('All');
    const [expandedId, setExpandedId] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    // Passwordless status lookup state
    const [lookupEmail, setLookupEmail] = useState(currentUser?.email || '');
    const [lookupCode, setLookupCode] = useState('');
    const [isLookingUp, setIsLookingUp] = useState(false);

    const applyFetchedList = useCallback((rawData) => {
        const list = Array.isArray(rawData)
            ? rawData
            : rawData?.applications || rawData?.items || (rawData ? [rawData] : []);
        const mapped = list.map(mapApplicationItem);
        setApplications(mapped);
        if (mapped.length > 0) {
            setExpandedId((prev) => prev || mapped[0].id);
        }
    }, []);

    const loadMyApplications = useCallback(async () => {
        const token = getAccessToken();
        if (!token) {
            setIsLoading(false);
            setErrorMessage('');
            return;
        }

        setIsLoading(true);
        setErrorMessage('');
        try {
            const res = await authFetch('/applications/me');
            if (res.status === 401 || res.status === 404) {
                setApplications([]);
                setErrorMessage(
                    'Sign in or use the status lookup below with your email to view live application updates.'
                );
                return;
            }
            if (!res.ok) {
                throw new Error(`Could not load applications (${res.status}).`);
            }
            const data = await res.json();
            applyFetchedList(data);
        } catch (err) {
            setApplications([]);
            setErrorMessage(err.message || 'Unable to sync applications right now.');
        } finally {
            setIsLoading(false);
        }
    }, [applyFetchedList]);

    useEffect(() => {
        if (currentUser?.email && !lookupEmail) {
            setLookupEmail(currentUser.email);
        }
    }, [currentUser, lookupEmail]);

    useEffect(() => {
        if (getAccessToken()) {
            loadMyApplications();
        } else {
            setIsLoading(false);
        }
    }, [loadMyApplications]);

    const handlePasswordlessLookup = async (e) => {
        e.preventDefault();
        const trimmedEmail = lookupEmail.trim();
        if (!trimmedEmail) {
            setErrorMessage('Please enter the email address you used when applying.');
            return;
        }

        setIsLookingUp(true);
        setErrorMessage('');
        try {
            const payload = {
                email: trimmedEmail,
                ...(lookupCode.trim()
                    ? {
                        application_id: lookupCode.trim(),
                        tracking_code: lookupCode.trim(),
                        reference_code: lookupCode.trim(),
                    }
                    : {}),
            };

            const res = await fetch(`${API_BASE}/candidates/lookup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(
                    data.detail ||
                    data.message ||
                    'No matching application status found for those details.'
                );
            }

            applyFetchedList(data);
        } catch (err) {
            setApplications([]);
            setErrorMessage(err.message || 'Unable to check application status.');
        } finally {
            setIsLookingUp(false);
        }
    };

    const visibleApps = applications.filter((app) => {
        if (filter === 'Active') return app.stage !== 'Rejected' && app.stage !== 'Offer';
        if (filter === 'Closed') return app.stage === 'Rejected' || app.stage === 'Offer';
        return true;
    });

    const activeCount = applications.filter(
        (a) => a.stage !== 'Rejected' && a.stage !== 'Offer'
    ).length;
    const interviewCount = applications.filter(
        (a) => a.stage === 'Interview' || a.stage === 'Offer'
    ).length;

    return (
        <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#FBF9F5] text-[#2C2825] font-serif flex flex-col">
            {/* Top Bar */}
            <header className="w-full border-b border-[#EBE5DE] px-4 sm:px-8 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-medium tracking-wide text-lg text-[#2C2825] truncate">
                        HireLoop
                    </span>
                    <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-[#F3EFEA] border border-[#EBE5DE] text-[#A65D37] shrink-0">
                        Candidate Portal
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 font-sans">
                    {currentUser?.email && (
                        <span className="hidden md:inline text-xs text-[#796E65] truncate max-w-[200px]">
                            {currentUser.email}
                        </span>
                    )}
                    {onBrowseRoles && (
                        <button
                            type="button"
                            onClick={onBrowseRoles}
                            className="text-xs px-3 py-2 rounded-xl bg-[#F3EFEA] hover:bg-[#EBE5DE] border border-[#EBE5DE] text-[#2C2825] transition"
                        >
                            Browse Open Roles
                        </button>
                    )}
                    {onLogout && getAccessToken() && (
                        <button
                            type="button"
                            onClick={onLogout}
                            className="text-xs px-3 py-2 rounded-xl bg-[#2C2825] hover:bg-[#403B37] text-[#FBF9F5] transition"
                        >
                            Log Out
                        </button>
                    )}
                </div>
            </header>

            <main className="max-w-5xl w-full min-w-0 mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6 sm:space-y-8 text-left">
                {/* Page Heading */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="min-w-0">
                        <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                            Applicant Workspace
                        </span>
                        <h1 className="text-2xl sm:text-4xl font-normal text-[#2C2825] mt-1 break-words">
                            Your Application History
                        </h1>
                        <p className="text-sm font-sans text-[#796E65] mt-1">
                            Track every role you have applied to and see live stage updates from the pipeline.
                        </p>
                    </div>

                    {getAccessToken() && (
                        <button
                            type="button"
                            onClick={loadMyApplications}
                            disabled={isLoading}
                            className="self-start sm:self-auto shrink-0 text-xs font-sans px-4 py-2.5 rounded-xl bg-[#EBE5DE] hover:bg-[#DED6CC] disabled:opacity-50 text-[#2C2825] transition"
                        >
                            {isLoading ? 'Refreshing...' : 'Refresh Status'}
                        </button>
                    )}
                </div>

                {/* Passwordless Status Lookup */}
                <form
                    onSubmit={handlePasswordlessLookup}
                    className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 font-sans"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div>
                            <h2 className="font-serif text-lg sm:text-xl text-[#2C2825]">
                                Check Application Status
                            </h2>
                            <p className="text-xs text-[#796E65]">
                                Enter your application email (and optional application ID) to sync live status.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                            type="email"
                            required
                            value={lookupEmail}
                            onChange={(e) => setLookupEmail(e.target.value)}
                            placeholder="candidate@example.com"
                            className="w-full min-w-0 px-3.5 py-2.5 bg-[#FBF9F5] text-[#2C2825] placeholder-[#9C8F84] border border-[#EBE5DE] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#C86D51]"
                        />
                        <input
                            type="text"
                            value={lookupCode}
                            onChange={(e) => setLookupCode(e.target.value)}
                            placeholder="Application ID (optional)"
                            className="w-full min-w-0 px-3.5 py-2.5 bg-[#FBF9F5] text-[#2C2825] placeholder-[#9C8F84] border border-[#EBE5DE] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#C86D51]"
                        />
                        <button
                            type="submit"
                            disabled={isLookingUp}
                            className="w-full px-4 py-2.5 bg-[#C86D51] hover:bg-[#B35C41] disabled:opacity-60 text-white text-xs sm:text-sm font-medium rounded-xl transition"
                        >
                            {isLookingUp ? 'Checking...' : 'Check Live Status'}
                        </button>
                    </div>
                </form>

                {errorMessage && (
                    <div className="p-3.5 rounded-2xl bg-[#F3EFEA] border border-[#C86D51] text-xs font-sans text-[#A65D37] break-words">
                        {errorMessage}
                    </div>
                )}

                {/* Metrics Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 font-sans">
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-4 sm:p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Total Applications
                        </span>
                        <p className="font-serif text-2xl sm:text-3xl text-[#2C2825] mt-1">
                            {applications.length}
                        </p>
                    </div>
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-4 sm:p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Active in Review
                        </span>
                        <p className="font-serif text-2xl sm:text-3xl text-[#C86D51] mt-1">
                            {activeCount}
                        </p>
                    </div>
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-4 sm:p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Interviews & Offers
                        </span>
                        <p className="font-serif text-2xl sm:text-3xl text-[#2C2825] mt-1">
                            {interviewCount}
                        </p>
                    </div>
                </div>

                {/* Filter Tabs */}
                <div className="flex flex-wrap items-center gap-2 font-sans">
                    {['All', 'Active', 'Closed'].map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setFilter(tab)}
                            className={`text-xs px-4 py-2 rounded-xl transition ${filter === tab
                                    ? 'bg-[#2C2825] text-[#FBF9F5]'
                                    : 'bg-[#F3EFEA] text-[#796E65] border border-[#EBE5DE] hover:text-[#2C2825]'
                                }`}
                        >
                            {tab}
                        </button>
                    ))}
                </div>

                {/* Application Cards */}
                <div className="space-y-4">
                    {isLoading || isLookingUp ? (
                        <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 text-center text-sm font-sans text-[#796E65]">
                            Syncing application status with database...
                        </div>
                    ) : visibleApps.length === 0 ? (
                        <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 sm:p-10 text-center space-y-3">
                            <p className="text-lg text-[#2C2825]">No applications in this view yet.</p>
                            <p className="text-xs font-sans text-[#796E65]">
                                Use the status lookup above with your email or explore open roles to apply.
                            </p>
                        </div>
                    ) : (
                        visibleApps.map((app) => {
                            const isRejected = app.stage === 'Rejected';
                            const currentStepIndex = PIPELINE_STEPS.findIndex(
                                (s) => s.id === app.stage
                            );
                            const isExpanded = expandedId === app.id;

                            return (
                                <div
                                    key={app.id}
                                    className="bg-[#F3EFEA] border border-[#EBE5DE] hover:border-[#C86D51]/60 rounded-2xl sm:rounded-3xl p-4 sm:p-6 transition space-y-4 sm:space-y-5 min-w-0"
                                >
                                    {/* Top Row: Role + Current Status Badge */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-sans text-[#8C7A6B]">
                                                <span>{app.department}</span>
                                                <span>·</span>
                                                <span>{app.location}</span>
                                                <span>·</span>
                                                <span>Applied {app.appliedAt}</span>
                                            </div>
                                            <h2 className="text-xl sm:text-2xl font-normal text-[#2C2825] mt-1 break-words">
                                                {app.jobTitle}
                                            </h2>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 font-sans self-start sm:self-center shrink-0">
                                            <span
                                                className={`text-xs font-medium px-3.5 py-1.5 rounded-full border ${isRejected
                                                        ? 'bg-[#EBE5DE] border-[#DED6CC] text-[#796E65]'
                                                        : app.stage === 'Offer'
                                                            ? 'bg-[#C86D51] border-[#C86D51] text-white'
                                                            : 'bg-[#FBF9F5] border-[#C86D51] text-[#A65D37]'
                                                    }`}
                                            >
                                                {app.stage}
                                            </span>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setExpandedId(isExpanded ? null : app.id)
                                                }
                                                className="text-xs px-3 py-1.5 rounded-xl bg-[#FBF9F5] border border-[#EBE5DE] hover:border-[#C86D51] text-[#2C2825] transition"
                                            >
                                                {isExpanded ? 'Hide Timeline' : 'View Timeline'}
                                            </button>
                                        </div>
                                    </div>

                                    {/* 4-Step Visual Progress Bar */}
                                    {!isRejected ? (
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 font-sans">
                                            {PIPELINE_STEPS.map((step, idx) => {
                                                const completed = idx <= currentStepIndex;
                                                const isCurrent = idx === currentStepIndex;
                                                return (
                                                    <div
                                                        key={step.id}
                                                        className={`p-3 rounded-2xl border transition min-w-0 ${isCurrent
                                                                ? 'bg-[#FBF9F5] border-[#C86D51]'
                                                                : completed
                                                                    ? 'bg-[#FBF9F5]/70 border-[#EBE5DE]'
                                                                    : 'bg-[#EBE5DE]/50 border-transparent opacity-65'
                                                            }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-1">
                                                            <span
                                                                className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${completed
                                                                        ? 'bg-[#C86D51] text-white'
                                                                        : 'bg-[#EBE5DE] text-[#796E65]'
                                                                    }`}
                                                            >
                                                                {step.number}
                                                            </span>
                                                            {isCurrent && (
                                                                <span className="text-[10px] uppercase tracking-wider text-[#A65D37] font-medium truncate">
                                                                    Current
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs font-medium text-[#2C2825] mt-2 truncate">
                                                            {step.label}
                                                        </p>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="bg-[#FBF9F5] border border-[#EBE5DE] rounded-2xl p-3.5 font-sans text-xs text-[#796E65]">
                                            This application is closed. Last updated {app.updatedAt}.
                                        </div>
                                    )}

                                    {/* Footer Meta + Expandable History */}
                                    <div className="pt-3 border-t border-[#EBE5DE] flex flex-wrap items-center justify-between gap-2 font-sans text-xs text-[#796E65]">
                                        <span className="truncate">
                                            Submitted CV:{' '}
                                            <strong className="font-medium text-[#2C2825]">
                                                {app.cvName}
                                            </strong>
                                        </span>
                                        <span>Last activity: {app.updatedAt}</span>
                                    </div>

                                    {isExpanded && (
                                        <div className="bg-[#FBF9F5] border border-[#EBE5DE] rounded-2xl p-4 space-y-3 font-sans">
                                            <span className="block text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                                                Status History
                                            </span>
                                            <div className="space-y-3 border-l-2 border-[#C86D51] pl-4 ml-1.5">
                                                {app.history.map((entry, i) => (
                                                    <div key={i} className="space-y-0.5 break-words">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-xs font-medium text-[#2C2825]">
                                                                {entry.stage}
                                                            </span>
                                                            <span className="text-[11px] text-[#8C7A6B]">
                                                                {entry.date}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs text-[#796E65]">
                                                            {entry.note}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </main>
        </div>
    );
}