import React, { useState, useEffect, useCallback } from 'react';
import KanbanBoard from './KanbanBoard';
import JobModal from './jobmodal';
import CandidateCvDrawer from './CandidateCvDrawer';
import { authFetch } from './auth';

const STAGE_STYLES = {
    Applied: { dot: 'bg-[#796E65]', pill: 'bg-[#EBE5DE] text-[#2C2825]' },
    Screening: { dot: 'bg-[#2F5D46]', pill: 'bg-[#E6EFEA] text-[#2F5D46]' },
    Interview: { dot: 'bg-[#2D4A6E]', pill: 'bg-[#E8EEF5] text-[#2D4A6E]' },
    Offer: { dot: 'bg-[#1E6B3B]', pill: 'bg-[#E3F1E8] text-[#1E6B3B]' },
    Rejected: { dot: 'bg-[#C86D51]', pill: 'bg-[#F5E4DE] text-[#A65D37]' },
};

// Backend job -> UI job. "department" and "skills" are UI-only (not in the jobs table).
function fromApiJob(job) {
    return {
        id: String(job.job_id),
        title: job.title,
        description: job.description || '',
        location: job.location || '',
        requirements: job.requirements || '',
        experience_level: job.experience_level || '',
        employment_type: job.employment_type || '',
        status: job.status,
        department: '',
        skills: [],
        archived: false,
    };
}

// UI job -> JobIn payload (the API rejects unknown fields)
function toApiJob(job) {
    const opt = (v) => (v && String(v).trim() ? String(v).trim() : null);
    return {
        title: job.title.trim(),
        description: opt(job.description),
        requirements: opt(job.requirements),
        experience_level: opt(job.experience_level),
        location: opt(job.location),
        employment_type: opt(job.employment_type),
        status: job.status || 'Draft',
    };
}

// Backend application -> UI application (Applicants list, Kanban, CV drawer)
function fromApiApplication(item) {
    const [firstName, ...rest] = (item.name || 'Applicant').split(' ');
    return {
        ...item,
        id: String(item.id),
        jobId: String(item.job_id),
        jobTitle: item.job_title,
        firstName,
        lastName: rest.join(' '),
        stage: item.stage,
        appliedAt: item.applied_at,
        updatedAt: item.updated_at,
        cvName: item.cv_name,
        cvUrl: item.cv_url,
        history: item.history || [],
    };
}

export default function JobsManagement({
    currentUser,
    jobs = [],
    setJobs,
    jobsLoading = false,
    jobsError = '',
    onRefreshJobs,
    onCreateJob,
    onUpdateJob,
    applications = [],
    setApplications,
    onLogout,
}) {
    const roleLower = String(currentUser?.role || '').toLowerCase();
    const canEdit = ['hr', 'manager', 'admin', 'recruiter'].includes(roleLower);
    const canMoveStages = roleLower !== 'interviewer';

    const [workspaceTab, setWorkspaceTab] = useState('jobs'); // 'jobs' | 'applicants' | 'kanban'

    const [applicantSearch, setApplicantSearch] = useState('');
    const [applicantStageFilter, setApplicantStageFilter] = useState('All');
    const [applicantJobFilter, setApplicantJobFilter] = useState('All');

    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [copiedId, setCopiedId] = useState(null);
    const [filterStatus, setFilterStatus] = useState('All');
    const [stageSyncError, setStageSyncError] = useState('');
    const [jobActionError, setJobActionError] = useState('');
    const [savingJob, setSavingJob] = useState(false);

    const [jobModalOpen, setJobModalOpen] = useState(false);
    const [modalEditingJob, setModalEditingJob] = useState(null);
    const [selectedCandidate, setSelectedCandidate] = useState(null);

    const [title, setTitle] = useState('');
    const [department, setDepartment] = useState('');
    const [description, setDescription] = useState('');
    const [status, setStatus] = useState('Open');
    const [skillsText, setSkillsText] = useState('');
    const [titleError, setTitleError] = useState('');

    const [loadError, setLoadError] = useState('');

    const readError = async (res, fallback) => {
        const data = await res.json().catch(() => ({}));
        return data.message || data.detail || fallback;
    };

    // Jobs of the recruiter's company (draft, open and closed)
    const loadJobs = useCallback(async () => {
        try {
            const res = await authFetch('/jobs');
            if (!res.ok) throw new Error(await readError(res, 'Could not load roles.'));
            const data = await res.json();
            setJobs((data.jobs || []).map(fromApiJob));
        } catch (err) {
            setLoadError(err.message || 'Could not reach the server.');
        }
    }, [setJobs]);

    // Applications of the recruiter's company, shared by Applicants and Kanban tabs
    const loadApplications = useCallback(async () => {
        try {
            const res = await authFetch('/applications');
            if (!res.ok) throw new Error(await readError(res, 'Could not load applications.'));
            const data = await res.json();
            setApplications((data.applications || []).map(fromApiApplication));
        } catch (err) {
            setLoadError(err.message || 'Could not reach the server.');
        }
    }, [setApplications]);

    useEffect(() => {
        loadJobs();
        loadApplications();
    }, [loadJobs, loadApplications]);

    // Returns true when the backend saved the move, false otherwise (caller reverts)
    const handleStageUpdate = async (appId, nextStage) => {
        if (!canMoveStages) return false;
        const current = applications.find((app) => String(app.id) === String(appId));
        if (!current || current.stage === nextStage) return false;

        const previousApplications = applications;
        setStageSyncError('');
        setApplications((prev) =>
            prev.map((app) => (String(app.id) === String(appId) ? { ...app, stage: nextStage } : app))
        );

        try {
            const res = await authFetch(`/applications/${appId}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: nextStage }),
            });
            if (!res.ok) throw new Error(await readError(res, 'Failed to save stage update.'));
            const data = await res.json();
            const updated = fromApiApplication(data.application);
            setApplications((prev) =>
                prev.map((app) => (String(app.id) === String(appId) ? updated : app))
            );
            if (selectedCandidate && String(selectedCandidate.id) === String(appId)) {
                setSelectedCandidate(updated);
            }
            return true;
        } catch (err) {
            setApplications(previousApplications);
            setStageSyncError(err?.message || 'Could not save stage change. Reverted.');
            return false;
        }
    };

    const parseSkills = (raw) => {
        if (!raw.trim()) return [];
        return raw
            .split(',')
            .map((item) => {
                const [namePart, weightPart] = item.split(':');
                return {
                    name: namePart.trim(),
                    weight: Number(weightPart?.trim()) || 25,
                };
            })
            .filter((s) => s.name);
    };

    const resetForm = () => {
        setTitle('');
        setDepartment('');
        setDescription('');
        setStatus('Open');
        setSkillsText('');
        setTitleError('');
        setJobActionError('');
        setEditingId(null);
        setShowForm(false);
    };

    const handleOpenCreate = () => {
        resetForm();
        setShowForm(true);
    };

    const handleOpenEdit = (job) => {
        setEditingId(job.id);
        setTitle(job.title);
        setDepartment(job.department || '');
        setDescription(job.description || '');
        setStatus(job.status);
        setSkillsText((job.skills || []).map((s) => `${s.name}:${s.weight}`).join(', '));
        setTitleError('');
        setJobActionError('');
        setShowForm(true);
    };

    // POST a new job or PUT an existing one; the backend only knows these fields
    const saveJob = async (job) => {
        const body = JSON.stringify(toApiJob(job));
        const res = job.id
            ? await authFetch(`/jobs/${job.id}`, { method: 'PUT', body })
            : await authFetch('/jobs', { method: 'POST', body });
        if (!res.ok) throw new Error(await readError(res, 'Could not save the role.'));
        const saved = fromApiJob((await res.json()).job);
        setJobs((prev) =>
            job.id
                ? prev.map((j) => (j.id === saved.id ? { ...saved, department: job.department, skills: job.skills } : j))
                : [{ ...saved, department: job.department, skills: job.skills }, ...prev]
        );
        return saved;
    };

    const handleSaveJob = async (e) => {
        e.preventDefault();
        if (!title.trim()) {
            setTitleError('Please enter a job title before saving.');
            return;
        }
        if (title.trim().length < 3) {
            setTitleError('Job title must be at least 3 characters.');
            return;
        }
        setTitleError('');
        setJobActionError('');

        const existing = jobs.find((job) => job.id === editingId);
        try {
            await saveJob({
                ...(existing || {}),
                id: editingId || null,
                title: title.trim(),
                department,
                description,
                status,
                skills: parseSkills(skillsText),
            });
            resetForm();
        } catch (err) {
            setTitleError(err.message);
        }
    };

    // Used by the Kanban "Create / Edit job" modal; errors are shown by the modal
    const handleModalSaveJob = async (jobPayload) => {
        await saveJob({
            ...jobPayload,
            id: jobPayload.id || null,
            status: jobPayload.id ? jobPayload.status : 'Open',
        });
    };

    const handleStatusChange = async (id, nextStatus) => {
        const job = jobs.find((j) => j.id === id);
        if (!job || job.status === nextStatus) return;
        setLoadError('');
        try {
            await saveJob({ ...job, status: nextStatus });
        } catch (err) {
            setLoadError(err.message);
        }
    };

    // Archiving closes the role (jobs with applications cannot be deleted)
    const handleArchive = (id) => handleStatusChange(id, 'Closed');

    const handleCopyLink = (jobId) => {
        const shareUrl = `${window.location.origin}/?job=${jobId}`;
        navigator.clipboard?.writeText(shareUrl);
        setCopiedId(jobId);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const visibleJobs = jobs.filter((job) => {
        if (filterStatus === 'Archived') return job.archived;
        if (job.archived) return false;
        if (filterStatus === 'All') return true;
        return job.status === filterStatus;
    });

    const filteredApplicants = applications.filter((app) => {
        const fullName = `${app.firstName || ''} ${app.lastName || ''}`.toLowerCase();
        const emailVal = (app.email || '').toLowerCase();
        const roleVal = (app.jobTitle || '').toLowerCase();
        const q = applicantSearch.trim().toLowerCase();

        const matchesSearch =
            !q || fullName.includes(q) || emailVal.includes(q) || roleVal.includes(q);
        const matchesStage =
            applicantStageFilter === 'All' || app.stage === applicantStageFilter;
        const matchesJob =
            applicantJobFilter === 'All' || String(app.jobId) === String(applicantJobFilter);
        return matchesSearch && matchesStage && matchesJob;
    });

    const activePipelineCount = applications.filter((a) =>
        ['Screening', 'Interview', 'Offer'].includes(a.stage)
    ).length;

    const newAppliedCount = applications.filter((a) => a.stage === 'Applied').length;

    return (
        <div className="min-h-screen bg-[#FBF9F5] text-[#2C2825] font-serif flex flex-col">
            <header className="w-full border-b border-[#EBE5DE] px-6 sm:px-8 py-4 flex flex-wrap justify-between items-center gap-3 bg-[#FBF9F5]/85 backdrop-blur-sm sticky top-0 z-20">
                <div className="flex items-center gap-4 flex-wrap">
                    <span className="font-medium tracking-wide text-lg text-[#2C2825] shrink-0">
                        HireLoop
                    </span>

                    <div className="flex items-center gap-1 font-sans bg-[#F3EFEA] p-1 rounded-xl border border-[#EBE5DE]">
                        <button
                            type="button"
                            onClick={() => setWorkspaceTab('jobs')}
                            className={`text-xs px-3 py-1 rounded-lg transition ${workspaceTab === 'jobs'
                                ? 'bg-[#2C2825] text-[#FBF9F5]'
                                : 'text-[#796E65] hover:text-[#2C2825]'
                                }`}
                        >
                            Roles
                        </button>
                        <button
                            type="button"
                            onClick={() => setWorkspaceTab('applicants')}
                            className={`text-xs px-3 py-1 rounded-lg transition inline-flex items-center gap-1.5 ${workspaceTab === 'applicants'
                                ? 'bg-[#2C2825] text-[#FBF9F5]'
                                : 'text-[#796E65] hover:text-[#2C2825]'
                                }`}
                        >
                            <span>Applicants</span>
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${workspaceTab === 'applicants'
                                    ? 'bg-[#FBF9F5]/20 text-[#FBF9F5]'
                                    : 'bg-[#EBE5DE] text-[#2C2825]'
                                    }`}
                            >
                                {applications.length}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setWorkspaceTab('kanban')}
                            className={`text-xs px-3 py-1 rounded-lg transition ${workspaceTab === 'kanban'
                                ? 'bg-[#C86D51] text-white'
                                : 'text-[#796E65] hover:text-[#2C2825]'
                                }`}
                        >
                            Kanban Board
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-3 font-sans">
                    <button
                        type="button"
                        onClick={onLogout}
                        className="text-xs px-4 py-2 rounded-lg bg-[#EBE5DE] hover:bg-[#DED6CC] text-[#2C2825] transition"
                    >
                        Log Out
                    </button>
                </div>
            </header>

            <main className="flex-1 px-6 sm:px-8 py-10">
                {loadError && (
                    <div className="max-w-5xl mx-auto mb-6 p-3.5 rounded-2xl bg-[#F5E4DE] border border-[#E7C6B9] text-xs font-sans text-[#A65D37] flex items-center justify-between">
                        <span>{loadError}</span>
                        <button
                            type="button"
                            onClick={() => setLoadError('')}
                            className="text-[11px] font-medium underline ml-4"
                        >
                            Dismiss
                        </button>
                    </div>
                )}
                {stageSyncError && (
                    <div className="max-w-5xl mx-auto mb-6 p-3.5 rounded-2xl bg-[#F5E4DE] border border-[#E7C6B9] text-xs font-sans text-[#A65D37] flex items-center justify-between">
                        <span>{stageSyncError}</span>
                        <button
                            type="button"
                            onClick={() => setStageSyncError('')}
                            className="text-[11px] font-medium underline ml-4"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {jobsError && (
                    <div className="max-w-4xl mx-auto mb-6 p-3.5 rounded-2xl bg-[#F5E4DE] border border-[#E7C6B9] text-xs font-sans text-[#A65D37] flex items-center justify-between gap-3">
                        <span>{jobsError}</span>
                        <div className="flex items-center gap-3 shrink-0">
                            {onRefreshJobs && (
                                <button
                                    type="button"
                                    onClick={onRefreshJobs}
                                    className="px-3 py-1 rounded-lg bg-[#C86D51] hover:bg-[#B35C41] text-white text-[11px] font-medium transition"
                                >
                                    Retry
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {jobActionError && (
                    <div className="max-w-4xl mx-auto mb-6 p-3.5 rounded-2xl bg-[#F5E4DE] border border-[#E7C6B9] text-xs font-sans text-[#A65D37] flex items-center justify-between">
                        <span>{jobActionError}</span>
                        <button
                            type="button"
                            onClick={() => setJobActionError('')}
                            className="text-[11px] font-medium underline ml-4"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {workspaceTab === 'kanban' ? (
                    <div className="max-w-7xl mx-auto">
                        <KanbanBoard
                            currentUser={currentUser}
                            jobs={jobs}
                            applications={applications}
                            onStageChange={handleStageUpdate}
                            onRefresh={loadApplications}
                            canEdit={canEdit}
                            stageStyles={STAGE_STYLES}
                            onOpenCreateJob={() => {
                                setModalEditingJob(null);
                                setJobModalOpen(true);
                            }}
                            onOpenEditJob={(job) => {
                                setModalEditingJob(job);
                                setJobModalOpen(true);
                            }}
                            onSelectCandidateCv={(candidate) => setSelectedCandidate(candidate)}
                        />

                        <JobModal
                            isOpen={jobModalOpen}
                            onClose={() => setJobModalOpen(false)}
                            initialJob={modalEditingJob}
                            onSaveJob={handleModalSaveJob}
                            onCloseJob={(id) => handleStatusChange(id, 'Closed')}
                        />

                        <CandidateCvDrawer
                            candidate={selectedCandidate}
                            onStageChange={handleStageUpdate}
                            onClose={() => setSelectedCandidate(null)}
                        />
                    </div>
                ) : workspaceTab === 'applicants' ? (
                    <div className="max-w-5xl mx-auto space-y-6 text-left">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                            <div>
                                <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                                    Workspace / Candidate History
                                </span>
                                <h1 className="text-3xl font-normal text-[#2C2825] mt-1">
                                    Applicant History
                                </h1>
                            </div>

                            <input
                                type="text"
                                value={applicantSearch}
                                onChange={(e) => setApplicantSearch(e.target.value)}
                                placeholder="Search name, email, or role..."
                                className="w-full sm:w-64 px-4 py-2 bg-[#F3EFEA] border border-[#EBE5DE] rounded-xl font-sans text-xs focus:outline-none focus:bg-white focus:border-[#C86D51]"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-sans">
                            <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl px-4 py-3 flex items-center justify-between">
                                <span className="text-xs text-[#796E65]">Total Applicants</span>
                                <span className="text-base font-medium text-[#2C2825] tabular-nums">
                                    {applications.length}
                                </span>
                            </div>
                            <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl px-4 py-3 flex items-center justify-between">
                                <span className="text-xs text-[#796E65]">Awaiting Review</span>
                                <span className="text-base font-medium text-[#A65D37] tabular-nums">
                                    {newAppliedCount}
                                </span>
                            </div>
                            <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-2xl px-4 py-3 flex items-center justify-between">
                                <span className="text-xs text-[#796E65]">Active Pipeline</span>
                                <span className="text-base font-medium text-[#2F5D46] tabular-nums">
                                    {activePipelineCount}
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 font-sans">
                            <div className="flex flex-wrap gap-1.5">
                                {['All', 'Applied', 'Screening', 'Interview', 'Offer', 'Rejected'].map((st) => (
                                    <button
                                        key={st}
                                        type="button"
                                        onClick={() => setApplicantStageFilter(st)}
                                        className={`text-xs px-3 py-1.5 rounded-full border transition ${applicantStageFilter === st
                                            ? 'bg-[#2C2825] text-[#FBF9F5] border-[#2C2825]'
                                            : 'bg-[#F3EFEA] text-[#796E65] border-[#EBE5DE] hover:text-[#2C2825]'
                                            }`}
                                    >
                                        {st}
                                    </button>
                                ))}
                            </div>

                            <div className="relative">
                                <select
                                    value={applicantJobFilter}
                                    onChange={(e) => setApplicantJobFilter(e.target.value)}
                                    aria-label="Filter by role"
                                    className="appearance-none pr-8 pl-3.5 py-1.5 bg-[#F3EFEA] border border-[#EBE5DE] rounded-xl text-xs text-[#2C2825] focus:outline-none focus:border-[#C86D51]"
                                >
                                    <option value="All">All Roles</option>
                                    {jobs.map((j) => (
                                        <option key={j.id} value={j.id}>
                                            {j.title}
                                        </option>
                                    ))}
                                </select>
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[#796E65]">
                                    ▾
                                </span>
                            </div>
                        </div>

                        {filteredApplicants.length === 0 ? (
                            <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 text-center font-sans text-sm text-[#796E65]">
                                No applicants match these filters.
                            </div>
                        ) : (
                            <div className="space-y-3 font-sans">
                                {filteredApplicants.map((app) => {
                                    const style = STAGE_STYLES[app.stage] || STAGE_STYLES.Applied;
                                    return (
                                        <div
                                            key={app.id}
                                            onClick={() => setSelectedCandidate(app)}
                                            className="cursor-pointer bg-[#F3EFEA] hover:bg-[#EFEAE3] border border-[#EBE5DE] hover:border-[#D4C7B8] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition"
                                        >
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2.5 flex-wrap">
                                                    <span className="text-sm font-medium text-[#2C2825]">
                                                        {app.firstName} {app.lastName}
                                                    </span>
                                                    <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full ${style.pill}`}>
                                                        {app.stage}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-[#796E65]">
                                                    {app.email} {app.phone ? `· ${app.phone}` : ''}
                                                </p>
                                                <p className="text-xs text-[#8C7A6B]">
                                                    Applied for <span className="text-[#2C2825]">{app.jobTitle}</span> · Applied {app.appliedAt} · Updated {app.updatedAt}
                                                </p>
                                                {(app.history || []).length > 0 && (
                                                    <p className="text-[11px] text-[#A65D37] pt-0.5">
                                                        History: {(app.history || []).map((h) => `${h.stage} (${h.at})`).join(' → ')}
                                                    </p>
                                                )}
                                            </div>

                                            <div
                                                className="flex items-center gap-2 shrink-0"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                {canMoveStages && (
                                                    <div className="relative">
                                                        <select
                                                            value={app.stage}
                                                            onChange={(e) => handleStageUpdate(app.id, e.target.value)}
                                                            aria-label={`Change stage for ${app.firstName}`}
                                                            className="appearance-none pr-7 pl-3 py-1.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-xs text-[#2C2825] focus:outline-none focus:border-[#C86D51]"
                                                        >
                                                            {Object.keys(STAGE_STYLES).map((stageName) => (
                                                                <option key={stageName} value={stageName}>
                                                                    {stageName}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#796E65]">
                                                            ▾
                                                        </span>
                                                    </div>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedCandidate(app)}
                                                    className="text-xs px-3.5 py-1.5 rounded-xl bg-[#FBF9F5] hover:bg-[#EBE5DE] border border-[#EBE5DE] text-[#2C2825] transition"
                                                >
                                                    View Details
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <CandidateCvDrawer
                            candidate={selectedCandidate}
                            onStageChange={handleStageUpdate}
                            onClose={() => setSelectedCandidate(null)}
                        />
                    </div>
                ) : (
                    <div className="max-w-4xl mx-auto space-y-8">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-left">
                            <div>
                                <span className="text-xs font-sans tracking-widest text-[#A65D37] uppercase">
                                    Workspace / Roles
                                </span>
                                <h1 className="text-3xl font-normal text-[#2C2825] mt-1">
                                    Jobs Management
                                </h1>
                            </div>

                            {canEdit && !showForm && (
                                <button
                                    type="button"
                                    onClick={handleOpenCreate}
                                    className="py-3 px-5 bg-[#C86D51] hover:bg-[#B35C41] text-white font-sans font-medium rounded-xl transition text-xs shadow-sm self-start sm:self-auto"
                                >
                                    + New Role
                                </button>
                            )}
                        </div>

                        {!canEdit && (
                            <div className="p-4 rounded-2xl bg-[#F3EFEA] border border-[#EBE5DE] text-xs font-sans text-[#796E65] text-left">
                                Viewing as <span className="font-medium text-[#2C2825]">{currentUser?.role || 'Team Member'}</span> (read-only access to job postings).
                            </div>
                        )}

                        {showForm && canEdit && (
                            <form
                                noValidate
                                onSubmit={handleSaveJob}
                                className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-6 sm:p-8 space-y-5 text-left font-sans"
                            >
                                <div className="flex justify-between items-center border-b border-[#EBE5DE] pb-3">
                                    <h2 className="font-serif text-xl text-[#2C2825]">
                                        {editingId ? 'Edit Role' : 'Create New Role'}
                                    </h2>
                                    <button
                                        type="button"
                                        disabled={savingJob}
                                        onClick={resetForm}
                                        className="text-xs text-[#8C7A6B] hover:text-[#2C2825]"
                                    >
                                        Cancel
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                                            Job Title
                                        </label>
                                        <input
                                            type="text"
                                            value={title}
                                            onChange={(e) => {
                                                setTitle(e.target.value);
                                                if (titleError) setTitleError('');
                                            }}
                                            placeholder="Frontend React Engineer"
                                            className={`w-full px-3.5 py-2.5 bg-[#FBF9F5] border rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 ${titleError
                                                ? 'border-[#C86D51]'
                                                : 'border-[#EBE5DE] focus:border-[#C86D51]'
                                                }`}
                                        />
                                        {titleError && (
                                            <p className="mt-2 text-xs text-[#A65D37] bg-[#F5E4DE]/70 border border-[#E7C6B9] rounded-xl px-3 py-2 flex items-center gap-2">
                                                <span className="w-1.5 h-1.5 rounded-full bg-[#C86D51] shrink-0" />
                                                <span>{titleError}</span>
                                            </p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                                            Department / Team
                                        </label>
                                        <input
                                            type="text"
                                            value={department}
                                            onChange={(e) => setDepartment(e.target.value)}
                                            placeholder="Engineering"
                                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                                        Description
                                    </label>
                                    <textarea
                                        rows="3"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Role expectations, responsibilities, and team context..."
                                        className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                                            Required Skills &amp; Weights (Skill:Weight)
                                        </label>
                                        <input
                                            type="text"
                                            value={skillsText}
                                            onChange={(e) => setSkillsText(e.target.value)}
                                            placeholder="React:50, JavaScript:30, Tailwind:20"
                                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider">
                                            Status
                                        </label>
                                        <select
                                            value={status}
                                            onChange={(e) => setStatus(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                        >
                                            <option value="Open">Open</option>
                                            <option value="Draft">Draft</option>
                                            <option value="Closed">Closed</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="pt-2 flex justify-end gap-3">
                                    <button
                                        type="submit"
                                        disabled={savingJob}
                                        className="px-6 py-2.5 bg-[#C86D51] hover:bg-[#B35C41] disabled:opacity-60 text-white font-medium rounded-xl transition text-xs shadow-sm"
                                    >
                                        {savingJob ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Role'}
                                    </button>
                                </div>
                            </form>
                        )}

                        <div className="flex flex-wrap gap-2 font-sans">
                            {['All', 'Open', 'Draft', 'Closed', 'Archived'].map((tab) => (
                                <button
                                    key={tab}
                                    type="button"
                                    onClick={() => setFilterStatus(tab)}
                                    className={`text-xs px-3.5 py-1.5 rounded-full border transition ${filterStatus === tab
                                        ? 'bg-[#2C2825] text-[#FBF9F5] border-[#2C2825]'
                                        : 'bg-[#F3EFEA] text-[#796E65] border-[#EBE5DE] hover:text-[#2C2825]'
                                        }`}
                                >
                                    {tab}
                                </button>
                            ))}
                        </div>

                        <div className="space-y-4">
                            {jobsLoading && jobs.length === 0 ? (
                                <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 text-center font-sans text-sm text-[#796E65]">
                                    Loading roles...
                                </div>
                            ) : visibleJobs.length === 0 ? (
                                <div className="bg-[#F3EFEA] border border-[#EBE5DE] rounded-3xl p-8 text-center font-sans text-sm text-[#796E65]">
                                    No roles in this view yet.
                                </div>
                            ) : (
                                visibleJobs.map((job) => {
                                    const roleApplicantCount = applications.filter(
                                        (a) => String(a.jobId) === String(job.id)
                                    ).length;

                                    return (
                                        <div
                                            key={job.id}
                                            className="bg-[#F3EFEA] hover:bg-[#EFEAE3] hover:border-[#D4C7B8] border border-[#EBE5DE] rounded-3xl p-6 text-left space-y-4 transition-all duration-150"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                <div>
                                                    <div className="flex items-center gap-2.5 flex-wrap">
                                                        <h3 className="text-xl font-normal text-[#2C2825]">{job.title}</h3>
                                                        <span
                                                            className={`text-[11px] font-sans inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border ${job.status === 'Open' && !job.archived
                                                                ? 'bg-[#FBF9F5] text-[#A65D37] border-[#C86D51]'
                                                                : 'bg-[#EBE5DE] text-[#796E65] border-[#DED6CC]'
                                                                }`}
                                                        >
                                                            <span
                                                                className={`w-1.5 h-1.5 rounded-full ${job.status === 'Open' && !job.archived
                                                                    ? 'bg-[#C86D51]'
                                                                    : 'bg-[#8C7A6B]'
                                                                    }`}
                                                            />
                                                            {job.archived ? 'Archived' : job.status}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setApplicantJobFilter(String(job.id));
                                                                setWorkspaceTab('applicants');
                                                            }}
                                                            className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-[#FBF9F5] hover:bg-[#EBE5DE] border border-[#EBE5DE] text-[#2C2825] transition tabular-nums"
                                                        >
                                                            {roleApplicantCount}{' '}
                                                            {roleApplicantCount === 1 ? 'applicant' : 'applicants'}
                                                        </button>
                                                    </div>
                                                    {job.department && (
                                                        <p className="text-xs font-sans text-[#8C7A6B] mt-1">{job.department}</p>
                                                    )}
                                                </div>

                                                {job.status === 'Open' && !job.archived && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopyLink(job.id)}
                                                        className="text-xs font-sans px-3.5 py-2 rounded-xl bg-[#FBF9F5] hover:bg-[#EBE5DE] border border-[#EBE5DE] text-[#2C2825] transition self-start"
                                                    >
                                                        {copiedId === job.id ? 'Link Copied ✓' : 'Copy Public Link'}
                                                    </button>
                                                )}
                                            </div>

                                            {job.description && (
                                                <p className="text-xs font-sans text-[#796E65] leading-relaxed">
                                                    {job.description}
                                                </p>
                                            )}

                                            {(job.skills || []).length > 0 && (
                                                <div className="flex flex-wrap gap-2 font-sans">
                                                    {(job.skills || []).map((skill, idx) => (
                                                        <span
                                                            key={idx}
                                                            className="text-[11px] px-2.5 py-1 rounded-lg bg-[#FBF9F5] border border-[#EBE5DE] text-[#796E65] tabular-nums"
                                                        >
                                                            {skill.name} · {skill.weight}%
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            {canEdit && (
                                                <div className="pt-3 border-t border-[#EBE5DE] flex flex-wrap items-center justify-between gap-3 font-sans">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[11px] text-[#8C7A6B]">Status:</span>
                                                        {['Open', 'Draft', 'Closed'].map((st) => (
                                                            <button
                                                                key={st}
                                                                type="button"
                                                                onClick={() => handleStatusChange(job.id, st)}
                                                                className={`text-[11px] px-2.5 py-1 rounded-lg transition ${job.status === st && !job.archived
                                                                    ? 'bg-[#C86D51] text-white'
                                                                    : 'bg-[#FBF9F5] text-[#796E65] border border-[#EBE5DE] hover:text-[#2C2825]'
                                                                    }`}
                                                            >
                                                                {st}
                                                            </button>
                                                        ))}
                                                    </div>

                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenEdit(job)}
                                                            className="text-xs text-[#796E65] hover:text-[#2C2825] transition"
                                                        >
                                                            Edit
                                                        </button>
                                                        {!job.archived && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleArchive(job.id)}
                                                                className="text-xs text-[#A65D37] hover:underline"
                                                            >
                                                                Archive
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}