"use client";

import { TENDER_FILE_HINT, TENDER_FILE_TYPES } from "@/lib/upload-tender-file";

/** Picks several of the buyer's files. The page decides when to send them. */
export function FilePicker({
  files,
  onChange,
  disabled,
  label = "Choose files",
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  function add(picked: File[]) {
    const names = new Set(picked.map((f) => f.name));
    // Picking a file again replaces it.
    onChange([...files.filter((f) => !names.has(f.name)), ...picked]);
  }

  return (
    <div>
      <label className="btn" style={{ cursor: "pointer" }}>
        <input
          type="file"
          multiple
          accept={TENDER_FILE_TYPES}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            add([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        {files.length > 0 ? "Add more files" : label}
      </label>
      <p style={{ fontSize: 14, color: "var(--muted)", margin: "8px 0 0" }}>
        {TENDER_FILE_HINT}
      </p>
      {files.map((file) => (
        <div
          key={file.name}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 15,
            marginTop: 4,
          }}
        >
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
            {file.name}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${file.name}`}
            disabled={disabled}
            onClick={() => onChange(files.filter((f) => f !== file))}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
