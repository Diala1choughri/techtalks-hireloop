export default function CandidateCvDrawer({ candidate, onClose }) {
    if (!candidate) return null;

    const cvUrl = candidate.cv_url || candidate.cvUrl || "";

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
            {/* Backdrop click closes drawer */}
            <div className="flex-1" onClick={onClose} />

            {/* Slide-over panel */}
            <aside className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-start justify-between border-b border-gray-200 p-5">
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900">
                            {candidate.full_name || candidate.name}
                        </h2>
                        <p className="text-sm text-gray-500">
                            {candidate.email}
                            {candidate.job_title ? ` • ${candidate.job_title}` : ""}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md px-2.5 py-1 text-sm text-gray-500 hover:bg-gray-100"
                    >
                        ✕
                    </button>
                </div>

                {/* Candidate Metadata */}
                <div className="grid grid-cols-2 gap-3 border-b border-gray-200 bg-gray-50 px-5 py-3 text-sm">
                    <div>
                        <span className="text-gray-500">Stage: </span>
                        <span className="font-medium text-gray-800">{candidate.stage}</span>
                    </div>
                    <div>
                        <span className="text-gray-500">Phone: </span>
                        <span className="font-medium text-gray-800">
                            {candidate.phone || "N/A"}
                        </span>
                    </div>
                </div>

                {/* CV Preview Area */}
                <div className="flex-1 overflow-y-auto p-5">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-gray-800">CV Preview</h3>
                        {cvUrl && (
                            <a
                                href={cvUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm font-medium text-blue-600 hover:underline"
                            >
                                Open in new tab ↗
                            </a>
                        )}
                    </div>

                    {cvUrl ? (
                        <iframe
                            src={cvUrl}
                            title="Candidate CV"
                            className="h-[70vh] w-full rounded-lg border border-gray-200"
                        />
                    ) : (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500">
                            No CV file uploaded for this candidate.
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
}