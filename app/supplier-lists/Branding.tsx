"use client";

import { useRef, useState } from "react";
import { brandTheme, dominantColour } from "@/lib/brand";
import { Section } from "./ui";

/** Big enough to print sharply on a cover, small enough to store. */
const MAX_WIDTH = 1000;
const MAX_HEIGHT = 500;

/** Redraws whatever the firm picked as a PNG, and finds its main colour. */
async function prepareLogo(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || MAX_WIDTH;
    const height = image.naturalHeight || MAX_HEIGHT;
    for (let shrink = 1; shrink > 0.2; shrink *= 0.7) {
      const scale =
        Math.min(MAX_WIDTH / width, MAX_HEIGHT / height, 1) * shrink;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/png"),
      );
      // The server takes up to 500 KB. A photo needs a few goes to fit.
      if (png && png.size <= 480_000) {
        const { data } = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        );
        return {
          png,
          preview: canvas.toDataURL("image/png"),
          colour: dominantColour(data),
        };
      }
    }
    throw new Error("too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Branding({
  firm,
  colour,
  initialLogo,
  onColour,
  send,
}: {
  firm: string;
  colour: string | null;
  initialLogo: string | null;
  onColour: (colour: string | null) => void;
  send: (request: () => Promise<Response>) => Promise<boolean>;
}) {
  const [logo, setLogo] = useState(initialLogo);
  const [problem, setProblem] = useState<string | null>(null);
  // Dragging in the colour picker fires constantly, so only the last one saves.
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const shown = draft ?? colour;
  const theme = brandTheme(shown);

  function pick(next: string) {
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      onColour(next.toLowerCase());
      setDraft(null);
    }, 500);
  }

  async function upload(file: File) {
    setProblem(null);
    let ready;
    try {
      ready = await prepareLogo(file);
    } catch {
      setProblem("We couldn’t read that picture. Try a PNG or JPG.");
      return;
    }
    const saved = await send(() =>
      fetch("/api/supplier-pack/logo", { method: "PUT", body: ready.png }),
    );
    if (!saved) return;
    setLogo(ready.preview);
    if (!colour && ready.colour) onColour(ready.colour);
  }

  async function remove() {
    const gone = await send(() =>
      fetch("/api/supplier-pack/logo", { method: "DELETE" }),
    );
    if (gone) setLogo(null);
  }

  return (
    <Section
      id="branding"
      title="Your branding"
      hint="Goes on your supplier pack, your policies and your tender responses."
    >
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px" }}>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => input.current?.click()}
            >
              {logo ? "Change logo" : "Add your logo"}
            </button>
            {logo && (
              <button type="button" className="btn ghost" onClick={remove}>
                Remove
              </button>
            )}
          </div>
          {problem && (
            <p
              role="alert"
              style={{ fontSize: 13, color: "var(--danger)", marginTop: 8 }}
            >
              {problem}
            </p>
          )}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginTop: 18,
              fontSize: 14,
            }}
          >
            <input
              type="color"
              value={shown ?? `#${theme.panel.toLowerCase()}`}
              onChange={(e) => pick(e.target.value)}
              style={{ width: 44, height: 32, padding: 2 }}
            />
            Your colour
          </label>
          {colour && (
            <button
              type="button"
              className="btn ghost sm"
              style={{ marginTop: 6 }}
              onClick={() => onColour(null)}
            >
              Use the standard look
            </button>
          )}
          <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12 }}>
            We adjust the text so it stays easy to read on any colour.
          </p>
        </div>

        <div
          aria-label="Preview of the cover"
          role="img"
          style={{
            width: 190,
            flexShrink: 0,
            background: "#fff",
            border: "1px solid var(--border)",
            boxShadow: "var(--shadow-md)",
            padding: 12,
          }}
        >
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              style={{
                display: "block",
                maxWidth: 90,
                maxHeight: 32,
                marginBottom: 10,
              }}
            />
          )}
          <div
            style={{
              background: `#${theme.panel}`,
              height: logo ? 138 : 180,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-end",
            }}
          >
            <span style={{ fontSize: 7, color: `#${theme.kicker}` }}>
              Company information and policies
            </span>
            <span
              style={{
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.2,
                color: `#${theme.onPanel}`,
                overflowWrap: "anywhere",
              }}
            >
              {firm}
            </span>
          </div>
          <div
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: "#16243A",
              marginTop: 10,
            }}
          >
            <span style={{ color: `#${theme.accent}` }}>1</span> Our business
          </div>
        </div>
      </div>
    </Section>
  );
}
