export default function KanbanFilters({
    searchQuery,
    onSearchChange,
    selectedJobId,
    onJobChange,
    selectedStage,
    onStageChange,
    jobs = [],
    stages = ["Applied", "Screening", "Interview", "Offer", "Rejected"],
    onOpenCreateJob,
    onOpenEditJob,
}) {
    const activeJob = jobs.find((j) => String(j.id) === String(selectedJobId));

    return (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-1 flex-wrap items-center gap-3">
                {/* Search Input */}
                <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Search candidate name or email..."
                    className="min-w-[220px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />

                {/* Job Dropdown Filter */}
                <select
                    value={selectedJobId}
                    onChange={(e) => onJobChange(e.target.value)}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                    <option value="all">All Jobs</option>
                    {jobs.map((job) => (
                        <option key={job.id} value={job.id}>
                            {job.title} {job.status === "closed" ? "(Closed)" : ""}
                        </option>
                    ))}
                </select>

                {/* Stage Dropdown Filter */}
                <select
                    value={selectedStage}
                    onChange={(e) => onStageChange(e.target.value)}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                    <option value="all">All Stages</option>
                    {stages.map((stage) => (
                        <option key={stage} value={stage}>
                            {stage}
                        </option>
                    ))}
                </select>

                {/* Reset Filters Button */}
                {(searchQuery || selectedJobId !== "all" || selectedStage !== "all") && (
                    <button
                        type="button"
                        onClick={() => {
                            onSearchChange("");
                            onJobChange("all");
                            onStageChange("all");
                        }}
                        className="text-sm font-medium text-gray-500 hover:text-gray-800"
                    >
                        Clear filters
                    </button>
                )}
            </div>

            {/* Job Management Actions */}
            <div className="flex items-center gap-2">
                {activeJob && (
                    <button
                        type="button"
                        onClick={() => onOpenEditJob(activeJob)}
                        className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                        Edit Selected Job
                    </button>
                )}
                <button
                    type="button"
                    onClick={onOpenCreateJob}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                    + New Job
                </button>
            </div>
        </div>
    );
}