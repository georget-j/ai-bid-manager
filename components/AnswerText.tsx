import { Fragment } from "react";
import { parseAnswer, type Inline } from "@/lib/answer-format";

function Text({ content }: { content: Inline[] }) {
  return content.map((part, i) =>
    part.style === "gap" ? (
      <mark
        key={i}
        style={{ background: "#ffe9a8", color: "#7a4b00", fontWeight: 600 }}
      >
        {/* The box for it is further down the card. */}
        {part.text.replace(/^\[ADD:\s*/i, "[")}
      </mark>
    ) : part.style === "bold" ? (
      <strong key={i}>{part.text}</strong>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

const cell = {
  padding: "8px 10px",
  textAlign: "left",
  verticalAlign: "top",
  borderBottom: "1px solid var(--border)",
} as const;

/** An answer laid out the way the Word file lays it out. */
export function AnswerText({ text }: { text: string }) {
  return parseAnswer(text).map((block, i) => {
    switch (block.type) {
      case "heading":
        return (
          <h4
            key={i}
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: "var(--ink)",
              margin: i === 0 ? "0 0 4px" : "14px 0 4px",
            }}
          >
            <Text content={block.content} />
          </h4>
        );
      case "list": {
        const List = block.ordered ? "ol" : "ul";
        return (
          <List
            key={i}
            style={{
              margin: "0 0 8px",
              paddingLeft: 20,
              listStyle: block.ordered ? "decimal" : "disc",
            }}
          >
            {block.items.map((item, j) => (
              <li key={j}>
                <Text content={item} />
              </li>
            ))}
          </List>
        );
      }
      case "quote":
        return (
          <blockquote
            key={i}
            style={{
              margin: "8px 0 10px",
              paddingLeft: 12,
              borderLeft: "3px solid var(--accent)",
              color: "var(--ink)",
            }}
          >
            <Text content={block.content} />
          </blockquote>
        );
      case "table":
        return (
          <div key={i} style={{ overflowX: "auto", margin: "4px 0 10px" }}>
            <table
              style={{
                width: "100%",
                minWidth: 480,
                borderCollapse: "collapse",
                fontSize: 14,
              }}
            >
              <thead>
                <tr>
                  {block.header.map((h, c) => (
                    <th key={c} style={{ ...cell, color: "var(--ink)" }}>
                      <Text content={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((content, c) => (
                      <td key={c} style={cell}>
                        <Text content={content} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return (
          <p key={i} style={{ margin: "0 0 8px" }}>
            <Text content={block.content} />
          </p>
        );
    }
  });
}
