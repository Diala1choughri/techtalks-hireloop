import React, { useState, useEffect, useCallback } from 'react';
import { authFetch } from './auth';

const PIPELINE_STEPS = [
    { id: 'Applied', label: 'Applied', number: '01' },
    { id: 'Screening', label: 'Screening', number: '02' },
    { id: 'Interview', label: 'Interview', number: '03' },
    { id: 'Offer', label: 'Offer', number: '04' },
];

const MOCK_MY_APPLICATIONS = [
    {
        id: 'app-101',
        jobTitle: 'Full-Stack Software Engineer',
        department: 'Engineering',
        location: 'Beirut / Hybrid',
        stage: 'Interview',
        appliedAt: 'Nov 24, 2026',
        updatedAt: '2 days ago',
        cvName: 'Diala_Choughari_CV.pdf',
        history: [
            { stage: 'Applied', date: 'Nov 24, 2026 · 10:15 AM', note: 'Application and PDF resume received.' },
            { stage: 'Screening', date: 'Nov 27, 2026 · 02:40 PM', note: 'Resume reviewed by the engineering hiring lead.' },
            { stage: 'Interview', date: 'Nov 30, 2026 · 11:00 AM', note: 'Shortlisted for technical & team interview.' },
        ],
    },
    {
        id: 'app-102',
        jobTitle: 'Python Backend / FastAPI Developer',
        department: 'Platform',
        location: 'Remote',
        stage: 'Screening',
        appliedAt: 'Nov 29, 2026',
        updatedAt: '5 hours ago',
        cvName: 'Diala_Choughari_CV.pdf',
        history: [
            { stage: 'Applied', date: 'Nov 29, 2026 · 04:20 PM', note: 'Application submitted.' },
            { stage: 'Screening', date: 'Dec 02, 2026 · 09:30 AM', note: 'Under active review by recruiting team.' },
        ],
    },
    {
        id: 'app-103',
        jobTitle: 'Frontend UI Engineer',
        department: 'Design Systems',
        location: 'Beirut',
        stage: 'Rejected',
        appliedAt: 'Nov 10, 2026',
        updatedAt: 'Nov 18, 2026',
        cvName: 'Diala_Choughari_CV.pdf',
        history: [
            { stage: 'Applied', date: 'Nov 10, 2026 · 01:05 PM', note: 'Application received.' },
            { stage: 'Screening', date: 'Nov 14, 2026 · 03:15 PM', note: 'Initial profile review completed.' },
            { stage: 'Rejected', date: 'Nov 18, 2026 · 05:00 PM', note: 'Position filled with an internal candidate.' },
        ],
    },
];

function normalizeStage(raw) {
    const val = String(raw || 'Applied').trim().toLowerCase();
    if (val === 'screening') return 'Screening';
    if (val === 'interview') return 'Interview';
    if (val === 'offer') return 'Offer';
    if (val === 'rejected') return 'Rejected';
    return 'Applied';
}

export default function CandidateDashboard({
    currentUser,
    onBrowseRoles,
    onLogout,
}) {
    const [applications, setApplications] = useState([]);
    const [filter, setFilter] = useState('All');
    const [expandedId, setExpandedId] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isPreviewMode, setIsPreviewMode] = useState(false);

    const loadMyApplications = useCallback(async () => {
        setIsLoading(true);
        try {
            const res = await authFetch('/applications/me');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const list = Array.isArray(data) ? data : data?.applications || data?.items || [];
            setApplications(
                list.map((item, idx) => ({
                    id: String(item.id ?? idx),
                    jobTitle: item.job_title || item.jobTitle || 'Open Role',
                    department: item.department || 'General',
                    location: item.location || 'Remote / Hybrid',
                    stage: normalizeStage(item.stage ?? item.status),
                    appliedAt: item.applied_at || item.appliedAt || 'Recently',
                    updatedAt: item.updated_at || item.updatedAt || 'Recently',
                    cvName: item.cv_name || item.cvName || 'Resume.pdf',
                    history: Array.isArray(item.history)
                        ? item.history
                        : [
                            {
                                stage: normalizeStage(item.stage ?? item.status),
                                date: item.updated_at || 'Latest update',
                                note: 'Current application status synced from pipeline.',
                            },
                        ],
                }))
            );
            setIsPreviewMode(false);
        } catch {
            setApplications(MOCK_MY_APPLICATIONS);
            setIsPreviewMode(true);
            setExpandedId('app-101');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadMyApplications();
    }, [loadMyApplications]);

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
        <div className="min-h-screen bg-[#FBF9F5] text-[#2C2825] font-serif flex flex-col">
            {/* Top Bar */}
            <header className="w-full border-b border-[#EBE5DE] px-6 sm:px-8 py-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <span className="font-medium tracking-wide text-lg text-[#2C2825]">
                        HireLoop
                    </span>
                    <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-[#F3EFEA] border border-[#EBE5DE] text-[#A65D37]">
                        Candidate Portal
                    </span>
                </div>

                <div className="flex items-center gap-3 font-sans">
                    {currentUser?.email && (
                        <span className="hidden sm:inline text-xs text-[#796E65]">
                            {currentUser.email}
                        </span>
                    )}
                    {onBrowseRoles && (
                        <button
                            type="button"
                            onClick={onBrowseRoles}
                            className="text-xs px-3.5 py-2 rounded-xl bg-[#F3EFEA] hover:bg-[#EBE5DE] border border-[#EBE5DE] text-[#2C2825] transition"
                        >
                            Browse Open Roles
                        </button>
                    )}
                    {onLogout && (
                        <button
                            type="button"
                            onClick={onLogout}
                            className="text-xs px-3.5 py-2 rounded-xl bg-[#2C2825] hover:bg-[#403B37] text-[#FBF9F5] transition"
                        >
                            Log Out
                        </button>
                    )}
                </div>
            </header>

            <main className="max-w-5xl w-full mx-auto px-6 py-10 space-y-8 text-left">
                {/* Page Heading */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                        <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                            Applicant Workspace {isPreviewMode ? '· Preview Mode' : ''}
                        </span>
                        <h1 className="text-3xl sm:text-4xl font-normal text-[#2C2825] mt-1">
                            Your Application History
                        </h1>
                        <p className="text-sm font-sans text-[#796E65] mt-1">
                            Track every role you have applied to and see live stage updates in one place.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={loadMyApplications}
                        disabled={isLoading}
                        className="self-start sm:self-auto text-xs font-sans px-4 py-2.5 rounded-xl bg-[#EBE5DE] hover:bg-[#DED6CC] disabled:opacity-50 text-[#2C2825] transition"
                    >
                        {isLoading ? 'Refreshing...' : 'Refresh Status'}
                    </button>
                </div>

                {/* Metrics Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-sans">
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Total Applications
                        </span>
                        <p className="font-serif text-3xl text-[#2C2825] mt-1">
                            {applications.length}
                        </p>
                    </div>
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Active in Review
                        </span>
                        <p className="font-serif text-3xl text-[#C86D51] mt-1">
                            {activeCount}
                        </p>
                    </div>
                    <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl p-5">
                        <span className="text-[11px] uppercase tracking-wider text-[#8C7A6B]">
                            Interviews & Offers
                        </span>
                        <p className="font-serif text-3xl text-[#2C2825] mt-1">
                            {interviewCount}
                        </p>
                    </div>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-2 font-sans">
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
                    {visibleApps.length === 0 ? (
                        <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-10 text-center space-y-3">
                            <p className="text-lg text-[#2C2825]">No applications in this view yet.</p>
                            <p className="text-xs font-sans text-[#796E65]">
                                Explore open roles to submit a new application with your PDF resume.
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
                                    className="bg-[#F3EFEA] border border-[#EBE5DE] hover:border-[#C86D51]/60 rounded-3xl p-6 transition space-y-5"
                                >
                                    {/* Top Row: Role + Current Status Badge */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans text-[#8C7A6B]">
                                                <span>{app.department}</span>
                                                <span>·</span>
                                                <span>{app.location}</span>
                                                <span>·</span>
                                                <span>Applied {app.appliedAt}</span>
                                            </div>
                                            <h2 className="text-2xl font-normal text-[#2C2825] mt-1">
                                                {app.jobTitle}
                                            </h2>
                                        </div>

                                        <div className="flex items-center gap-2.5 font-sans self-start sm:self-center">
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
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-sans">
                                            {PIPELINE_STEPS.map((step, idx) => {
                                                const completed = idx <= currentStepIndex;
                                                const isCurrent = idx === currentStepIndex;
                                                return (
                                                    <div
                                                        key={step.id}
                                                        className={`p-3 rounded-2xl border transition ${isCurrent
                                                                ? 'bg-[#FBF9F5] border-[#C86D51]'
                                                                : completed
                                                                    ? 'bg-[#FBF9F5]/70 border-[#EBE5DE]'
                                                                    : 'bg-[#EBE5DE]/50 border-transparent opacity-65'
                                                            }`}
                                                    >
                                                        <div className="flex items-center justify-between">
                                                            <span
                                                                className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${completed
                                                                        ? 'bg-[#C86D51] text-white'
                                                                        : 'bg-[#EBE5DE] text-[#796E65]'
                                                                    }`}
                                                            >
                                                                {step.number}
                                                            </span>
                                                            {isCurrent && (
                                                                <span className="text-[10px] uppercase tracking-wider text-[#A65D37] font-medium">
                                                                    Current
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs font-medium text-[#2C2825] mt-2">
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
                                        <span>
                                            Submitted CV: <strong className="font-medium text-[#2C2825]">{app.cvName}</strong>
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
                                                    <div key={i} className="space-y-0.5">
                                                        <div className="flex items-center gap-2">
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