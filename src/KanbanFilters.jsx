import React, { useState, useEffect, useRef } from 'react';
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
    const canEdit = ['hr', 'admin', 'recruiter'].includes(roleLower);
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

    const jobsRef = useRef(jobs);
    jobsRef.current = jobs;

    useEffect(() => {
        let active = true;

        const loadApplications = async () => {
            try {
                const res = await authFetch('/applications');
                if (!res.ok) return;
                const data = await res.json().catch(() => null);
                const list = Array.isArray(data) ? data : data?.applications || data?.items;

                if (active && Array.isArray(list) && list.length > 0 && setApplications) {
                    const currentJobs = jobsRef.current || [];
                    const normalized = list.map((item, idx) => {
                        const rawJobId = item.job_id ?? item.jobId ?? '';
                        const jobMatch = currentJobs.find(
                            (j) => String(j.id ?? j.job_id) === String(rawJobId)
                        );
                        const firstName =
                            item.first_name ||
                            item.firstName ||
                            (item.name ? item.name.split(' ')[0] : 'Candidate');
                        const lastName =
                            item.last_name ||
                            item.lastName ||
                            (item.name ? item.name.split(' ').slice(1).join(' ') : '');
                        const stage = item.stage || item.status || 'Applied';
                        const appliedAt =
                            item.applied_at || item.appliedAt || item.created_at || 'Recent';

                        return {
                            ...item,
                            id: String(item.id ?? `app-${idx}`),
                            jobId: String(rawJobId),
                            jobTitle:
                                item.job_title || item.jobTitle || jobMatch?.title || 'Open Position',
                            firstName,
                            lastName,
                            stage,
                            appliedAt,
                            updatedAt: item.updated_at || item.updatedAt || appliedAt,
                            history:
                                Array.isArray(item.history) && item.history.length > 0
                                    ? item.history
                                    : [{ stage: 'Applied', at: appliedAt, note: 'Application recorded' }],
                        };
                    });

                    setApplications(normalized);
                }
            } catch {
                // Keep lifted App.jsx state when backend is offline
            }
        };

        loadApplications();
        return () => {
            active = false;
        };
    }, [setApplications]);

    const handleStageUpdate = async (appId, nextStage) => {
        if (!canMoveStages || !setApplications) return;

        const previousApplications = applications;
        const today = new Date().toISOString().slice(0, 10);
        setStageSyncError('');

        setApplications((prev) =>
            prev.map((app) => {
                if (String(app.id) !== String(appId) || app.stage === nextStage) return app;
                const nextEntry = {
                    stage: nextStage,
                    at: today,
                    note: `Moved to ${nextStage} by ${currentUser?.name || currentUser?.email || 'Recruiter'}`,
                };
                const updated = {
                    ...app,
                    stage: nextStage,
                    updatedAt: today,
                    history: [...(app.history || []), nextEntry],
                };
                if (selectedCandidate && String(selectedCandidate.id) === String(appId)) {
                    setSelectedCandidate(updated);
                }
                return updated;
            })
        );

        if (String(appId).startsWith('app-')) {
            return;
        }

        try {
            const res = await authFetch(`/applications/${appId}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: nextStage }),
            });

            if (!res.ok && res.status !== 404 && res.status !== 405) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || errData.message || 'Failed to save stage update.');
            }
        } catch (err) {
            setApplications(previousApplications);
            setStageSyncError(err?.message || 'Could not persist stage change. Reverted.');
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

    const handleSaveJob = async (e) => {
        e.preventDefault();
        if (!title.trim()) {
            setTitleError('Please enter a job title before saving.');
            return;
        }
        setTitleError('');
        setJobActionError('');

        const formattedSkills = parseSkills(skillsText);
        const payload = {
            company: currentUser?.company || 'HireLoop',
            title: title.trim(),
            department: department.trim(),
            description: description.trim(),
            status,
            skills: formattedSkills,
            archived: false,
        };

        setSavingJob(true);
        try {
            if (editingId) {
                if (onUpdateJob) {
                    const result = await onUpdateJob(editingId, payload);
                    if (result && result.ok === false) {
                        setJobActionError(result.error || 'Could not update role.');
                        return;
                    }
                } else if (setJobs) {
                    setJobs(
                        jobs.map((job) =>
                            job.id === editingId ? { ...job, ...payload } : job
                        )
                    );
                }
            } else if (onCreateJob) {
                const result = await onCreateJob(payload);
                if (result && result.ok === false) {
                    setJobActionError(result.error || 'Could not create role.');
                    return;
                }
            } else if (setJobs) {
                const newJob = {
                    id: String(Date.now()),
                    ...payload,
                };
                setJobs([newJob, ...jobs]);
            }

            resetForm();
        } finally {
            setSavingJob(false);
        }
    };

    const handleModalSaveJob = async (jobPayload) => {
        setJobActionError('');
        if (jobPayload.id) {
            if (onUpdateJob) {
                const result = await onUpdateJob(jobPayload.id, jobPayload);
                if (result && result.ok === false) {
                    setJobActionError(result.error || 'Could not update role.');
                    return false;
                }
            } else if (setJobs) {
                setJobs(
                    jobs.map((job) =>
                        job.id === jobPayload.id ? { ...job, ...jobPayload } : job
                    )
                );
            }
            return true;
        }

        const payload = {
            company: jobPayload.company || currentUser?.company || 'HireLoop',
            title: jobPayload.title,
            department: jobPayload.department || '',
            location: jobPayload.location || '',
            description: jobPayload.description || '',
            status: jobPayload.status || 'Open',
            skills: jobPayload.skills || [],
            archived: false,
        };

        if (onCreateJob) {
            const result = await onCreateJob(payload);
            if (result && result.ok === false) {
                setJobActionError(result.error || 'Could not create role.');
                return false;
            }
        } else if (setJobs) {
            const newJob = {
                id: String(Date.now()),
                ...payload,
            };
            setJobs([newJob, ...jobs]);
        }
        return true;
    };

    const handleStatusChange = async (id, nextStatus) => {
        setJobActionError('');
        if (onUpdateJob) {
            const result = await onUpdateJob(id, { status: nextStatus, archived: false });
            if (result && result.ok === false) {
                setJobActionError(result.error || 'Could not update role status.');
            }
            return;
        }

        setJobs?.(
            jobs.map((job) =>
                job.id === id ? { ...job, status: nextStatus, archived: false } : job
            )
        );
    };

    const handleArchive = async (id) => {
        setJobActionError('');
        if (onUpdateJob) {
            const result = await onUpdateJob(id, { archived: true, status: 'Closed' });
            if (result && result.ok === false) {
                setJobActionError(result.error || 'Could not archive role.');
            }
            return;
        }

        setJobs?.(
            jobs.map((job) =>
                job.id === id ? { ...job, archived: true, status: 'Closed' } : job
            )
        );
    };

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
                                id="applicant-search"
                                name="applicantSearch"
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
                                    id="applicant-job-filter"
                                    name="applicantJobFilter"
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
                                                            id={`stage-select-${app.id}`}
                                                            name={`stage-${app.id}`}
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
                                        <label
                                            htmlFor="job-title"
                                            className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider"
                                        >
                                            Job Title
                                        </label>
                                        <input
                                            id="job-title"
                                            name="title"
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
                                        <label
                                            htmlFor="job-department"
                                            className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider"
                                        >
                                            Department / Team
                                        </label>
                                        <input
                                            id="job-department"
                                            name="department"
                                            type="text"
                                            value={department}
                                            onChange={(e) => setDepartment(e.target.value)}
                                            placeholder="Engineering"
                                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label
                                        htmlFor="job-description"
                                        className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider"
                                    >
                                        Description
                                    </label>
                                    <textarea
                                        id="job-description"
                                        name="description"
                                        rows="3"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Role expectations, responsibilities, and team context..."
                                        className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="sm:col-span-2">
                                        <label
                                            htmlFor="job-skills"
                                            className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider"
                                        >
                                            Required Skills &amp; Weights (Skill:Weight)
                                        </label>
                                        <input
                                            id="job-skills"
                                            name="skills"
                                            type="text"
                                            value={skillsText}
                                            onChange={(e) => setSkillsText(e.target.value)}
                                            placeholder="React:50, JavaScript:30, Tailwind:20"
                                            className="w-full px-3.5 py-2.5 bg-[#FBF9F5] border border-[#EBE5DE] rounded-xl text-sm transition focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#C86D51]/25 focus:border-[#C86D51]"
                                        />
                                    </div>

                                    <div>
                                        <label
                                            htmlFor="job-status"
                                            className="block text-xs font-medium text-[#796E65] mb-1.5 uppercase tracking-wider"
                                        >
                                            Status
                                        </label>
                                        <select
                                            id="job-status"
                                            name="status"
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