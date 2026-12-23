import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { RFPProcessor } from "@/components/RFPProcessor";

export const metadata = { title: `Answer a buyer's form | ${PRODUCT_NAME}` };

/** For a form or question list that didn't come from a tender on the site. */
export default function AnswerFormPage() {
  return (
    <div style={{ maxWidth: 980 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Answer a buyer&apos;s form</h1>
        <p className="subtitle">
          Upload a form or list of questions a buyer sent you, and we&apos;ll
          help you answer it. It saves as you go, and you can come back to it
          from{" "}
          <Link href="/pipeline" style={{ color: "var(--accent)" }}>
            My bids
          </Link>
          .
        </p>
      </div>
      <RFPProcessor />
    </div>
  );
}
