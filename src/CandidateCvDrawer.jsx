import { useEffect, useState } from "react";
import { authFetch } from "./auth";

// The CV endpoint needs the Bearer token, so an <iframe src> or <a href> to it
// would get 401. Fetch it with authFetch and show/download it as a blob URL.
export default function CandidateCvDrawer({ candidate, onClose }) {
    const cvUrl = candidate?.cv_url || candidate?.cvUrl || "";
    const cvName = candidate?.cv_name || candidate?.cvName || "CV";
    const [blobUrl, setBlobUrl] = useState("");
    const [isPdf, setIsPdf] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!cvUrl) return undefined;
        let objectUrl = "";
        let active = true;
        setBlobUrl("");
        setError("");
        setLoading(true);

        authFetch(cvUrl)
            .then(async (res) => {
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    throw new Error(data.message || data.detail || "Could not load the CV.");
                }
                const blob = await res.blob();
                if (!active) return;
                objectUrl = URL.createObjectURL(blob);
                setIsPdf(blob.type === "application/pdf");
                setBlobUrl(objectUrl);
            })
            .catch((err) => active && setError(err.message || "Could not load the CV."))
            .finally(() => active && setLoading(false));

        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [cvUrl]);

    if (!candidate) return null;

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
                            {candidate.full_name || candidate.name ||
                                [candidate.firstName, candidate.lastName].filter(Boolean).join(" ")}
                        </h2>
                        <p className="text-sm text-gray-500">
                            {candidate.email}
                            {candidate.job_title || candidate.jobTitle
                                ? ` • ${candidate.job_title || candidate.jobTitle}`
                                : ""}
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
                        <span className="font-medium text-gray-800">
                            {candidate.stage}
                            {candidate.stage_name && candidate.stage_name !== candidate.stage
                                ? ` (${candidate.stage_name})`
                                : ""}
                        </span>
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
                        {blobUrl && (
                            <a
                                href={blobUrl}
                                download={cvName}
                                className="text-sm font-medium text-blue-600 hover:underline"
                            >
                                Download CV ↓
                            </a>
                        )}
                    </div>

                    {!cvUrl ? (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500">
                            No CV file uploaded for this candidate.
                        </div>
                    ) : loading ? (
                        <div className="flex h-48 items-center justify-center text-sm text-gray-500">
                            Loading CV...
                        </div>
                    ) : error ? (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-red-200 text-sm text-red-600">
                            {error}
                        </div>
                    ) : isPdf ? (
                        <iframe
                            src={blobUrl}
                            title="Candidate CV"
                            className="h-[70vh] w-full rounded-lg border border-gray-200"
                        />
                    ) : (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500">
                            DOCX files cannot be previewed. Use “Download CV”.
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
}
