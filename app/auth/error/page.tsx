import Link from "next/link";

export default function AuthErrorPage() {
  return (
    <div className="login-page">
      <div className="login-card">
        <h1 className="login-title">That link has run out</h1>
        <p className="login-note">
          Links work once, for a short time. Ask for a new one, or sign in.
        </p>
        <Link href="/login" className="btn primary">
          Sign in
        </Link>
      </div>
    </div>
  );
}
