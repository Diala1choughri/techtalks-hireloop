import { useState, useEffect } from "react";

export default function JobModal({
    isOpen,
    onClose,
    initialJob = null,
    onSaveJob,
    onCloseJob,
}) {
    const isEditMode = Boolean(initialJob);

    const [title, setTitle] = useState("");
    const [department, setDepartment] = useState("");
    const [location, setLocation] = useState("");
    const [description, setDescription] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (initialJob) {
            setTitle(initialJob.title || "");
            setDepartment(initialJob.department || "");
            setLocation(initialJob.location || "");
            setDescription(initialJob.description || "");
        } else {
            setTitle("");
            setDepartment("");
            setLocation("");
            setDescription("");
        }
        setError("");
    }, [initialJob, isOpen]);

    if (!isOpen) return null;

    async function handleSubmit(e) {
        e.preventDefault();
        if (!title.trim()) return;

        setSaving(true);
        setError("");
        try {
            await onSaveJob({
                ...(initialJob || {}),
                title: title.trim(),
                department: department.trim(),
                location: location.trim(),
                description: description.trim(),
                status: initialJob?.status || "Open",
            });
            onClose();
        } catch (err) {
            setError(err?.message || "Could not save the role.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 font-sans">
            <div className="w-full max-w-lg rounded-3xl border border-[#EBE5DE] bg-[#FBF9F5] p-6 text-[#2C2825] shadow-xl">
                <div className="mb-4 flex items-center justify-between border-b border-[#EBE5DE] pb-3">
                    <h2 className="font-serif text-xl text-[#2C2825]">
                        {isEditMode ? "Edit Job Posting" : "Create Job Posting"}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg px-2 py-1 text-sm text-[#796E65] hover:bg-[#EBE5DE]"
                    >
                        ✕
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-[#796E65]">
                            Job Title *
                        </label>
                        <input
                            type="text"
                            required
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. Frontend React Engineer"
                            className="w-full rounded-xl border border-[#EBE5DE] bg-[#F3EFEA] px-3.5 py-2 text-sm focus:border-[#C86D51] focus:outline-none"
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-[#796E65]">
                                Department
                            </label>
                            <input
                                type="text"
                                value={department}
                                onChange={(e) => setDepartment(e.target.value)}
                                placeholder="Engineering"
                                className="w-full rounded-xl border border-[#EBE5DE] bg-[#F3EFEA] px-3.5 py-2 text-sm focus:border-[#C86D51] focus:outline-none"
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-[#796E65]">
                                Location
                            </label>
                            <input
                                type="text"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                placeholder="Remote / Beirut"
                                className="w-full rounded-xl border border-[#EBE5DE] bg-[#F3EFEA] px-3.5 py-2 text-sm focus:border-[#C86D51] focus:outline-none"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-[#796E65]">
                            Description
                        </label>
                        <textarea
                            rows={3}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Role summary and requirements..."
                            className="w-full rounded-xl border border-[#EBE5DE] bg-[#F3EFEA] px-3.5 py-2 text-sm focus:border-[#C86D51] focus:outline-none"
                        />
                    </div>

                    {error && (
                        <p className="rounded-xl bg-[#F5E4DE] px-3 py-2 text-xs text-[#A65D37]">{error}</p>
                    )}

                    <div className="flex items-center justify-between pt-2">
                        {isEditMode && initialJob.status !== "Closed" ? (
                            <button
                                type="button"
                                onClick={async () => {
                                    await onCloseJob(initialJob.id);
                                    onClose();
                                }}
                                className="rounded-xl border border-[#C86D51] px-3 py-2 text-xs font-medium text-[#A65D37] hover:bg-[#F3EFEA]"
                            >
                                Close Job
                            </button>
                        ) : (
                            <div />
                        )}

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-xl border border-[#EBE5DE] bg-[#F3EFEA] px-4 py-2 text-xs font-medium text-[#796E65] hover:text-[#2C2825]"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="rounded-xl bg-[#C86D51] px-4 py-2 text-xs font-medium text-white hover:bg-[#B35C41] disabled:opacity-50"
                            >
                                {saving ? "Saving..." : isEditMode ? "Save Changes" : "Create Job"}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}