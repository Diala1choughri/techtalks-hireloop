import React, { useEffect, useState } from 'react';
import { authFetch } from './auth';

function extractFilename(contentDisposition, fallback = 'candidate_CV.pdf') {
    if (!contentDisposition) return fallback;
    const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf8Match && utf8Match[1]) {
        return decodeURIComponent(utf8Match[1]).replace(/["']/g, '');
    }
    const asciiMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    if (asciiMatch && asciiMatch[1]) {
        return asciiMatch[1].trim();
    }
    return fallback;
}

export default function CandidateCvDrawer({ candidate, onClose }) {
    const [fileUrl, setFileUrl] = useState('');
    const [fileName, setFileName] = useState('');
    const [mimeType, setMimeType] = useState('');
    const [loadingCv, setLoadingCv] = useState(false);
    const [cvError, setCvError] = useState('');

    const applicationId = candidate?.application_id || candidate?.id;
    const candidateName = candidate?.full_name || candidate?.name || 'Candidate';
    const initialCvName =
        candidate?.cv_name || `${candidateName.trim().replace(/\s+/g, '_')}_CV`;
    const hasCv = Boolean(
        candidate?.cv_url ||
        candidate?.cvUrl ||
        candidate?.cv_name ||
        candidate?.cv_file_path ||
        applicationId
    );

    useEffect(() => {
        if (!candidate || !applicationId || !hasCv) {
            setFileUrl('');
            setFileName('');
            setMimeType('');
            setCvError('');
            setLoadingCv(false);
            return;
        }

        let isCancelled = false;
        let objectUrl = '';

        async function fetchCv() {
            setLoadingCv(true);
            setCvError('');
            setFileUrl('');
            setFileName(initialCvName);

            try {
                const res = await authFetch(`/applications/${applicationId}/cv`);

                if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    throw new Error(
                        errData.detail ||
                        errData.message ||
                        (res.status === 404
                            ? 'CV file not found on the server.'
                            : `Failed to load CV (${res.status}).`)
                    );
                }

                const blob = await res.blob();
                const detectedMime =
                    blob.type || res.headers.get('content-type') || 'application/octet-stream';
                const inferredExt = detectedMime.includes('pdf')
                    ? '.pdf'
                    : detectedMime.includes('wordprocessingml')
                        ? '.docx'
                        : '';
                const defaultName = initialCvName.includes('.')
                    ? initialCvName
                    : `${initialCvName}${inferredExt || '.pdf'}`;
                const resolvedName = extractFilename(
                    res.headers.get('content-disposition'),
                    defaultName
                );

                objectUrl = URL.createObjectURL(blob);

                if (isCancelled) {
                    URL.revokeObjectURL(objectUrl);
                    return;
                }

                setFileUrl(objectUrl);
                setFileName(resolvedName);
                setMimeType(detectedMime);
            } catch (err) {
                if (!isCancelled) {
                    setCvError(err.message || 'Could not load CV file.');
                }
            } finally {
                if (!isCancelled) {
                    setLoadingCv(false);
                }
            }
        }

        fetchCv();

        return () => {
            isCancelled = true;
            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [candidate, applicationId, hasCv, initialCvName]);

    if (!candidate) return null;

    const handleDownload = () => {
        if (!fileUrl) return;
        const link = document.createElement('a');
        link.href = fileUrl;
        link.download = fileName || initialCvName;
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    const isPdf =
        mimeType.includes('pdf') || (fileName || initialCvName).toLowerCase().endsWith('.pdf');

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
                            {candidate.phone || 'N/A'}
                        </span>
                    </div>
                </div>

                {/* CV Preview & Download Area */}
                <div className="flex-1 overflow-y-auto p-5">
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-gray-800">CV Preview</h3>
                            {hasCv && (
                                <p className="truncate text-xs text-gray-500">
                                    {fileName || initialCvName}
                                </p>
                            )}
                        </div>

                        {fileUrl && (
                            <div className="flex shrink-0 items-center gap-3">
                                <button
                                    type="button"
                                    onClick={handleDownload}
                                    className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
                                >
                                    Download CV
                                </button>
                                <a
                                    href={fileUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-sm font-medium text-blue-600 hover:underline"
                                >
                                    Open in new tab ↗
                                </a>
                            </div>
                        )}
                    </div>

                    {!hasCv ? (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500">
                            No CV file uploaded for this candidate.
                        </div>
                    ) : loadingCv ? (
                        <div className="flex h-48 items-center justify-center rounded-lg border border-gray-200 text-sm text-gray-500">
                            Loading CV...
                        </div>
                    ) : cvError ? (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                            {cvError}
                        </div>
                    ) : isPdf && fileUrl ? (
                        <iframe
                            src={fileUrl}
                            title="Candidate CV"
                            className="h-[70vh] w-full rounded-lg border border-gray-200"
                        />
                    ) : (
                        <div className="flex h-56 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
                            <p className="text-sm text-gray-700">
                                Inline preview is only available for PDF files. Click below to
                                download <span className="font-medium">{fileName}</span>.
                            </p>
                            <button
                                type="button"
                                onClick={handleDownload}
                                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                            >
                                Download {fileName}
                            </button>
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
}
