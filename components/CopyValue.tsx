"use client";

import { useState } from "react";

/** A labelled value with a button to copy it into someone else's form. */
export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The value is on the page to select by hand.
    }
  }

  return (
    <div className="copy-value">
      <span>
        <span className="copy-label">{label}</span>
        {value}
      </span>
      <button
        type="button"
        className="btn ghost"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={copy}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
