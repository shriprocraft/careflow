"use client";
import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { Brand, Clinician } from "./art";
import { Button } from "./ui/button";
import { api } from "@/lib/browser";

export function Login({ demo }: { demo: boolean }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [show, toggle] = useState(false),
    [busy, loading] = useState(false),
    [error, fail] = useState("");
  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    loading(true);
    fail("");
    try {
      await api("auth/login", "POST", { email: email.trim(), password });
      location.replace("/");
    } catch (error) {
      fail((error as Error).message);
      loading(false);
    }
  }
  return (
    <main className="login-shell">
      <section className="login-frame">
        <div className="intro">
          <div className="brand">
            <span>
              <Brand />
            </span>
            Careflow
          </div>
          <div className="intro-copy">
            <h1>
              Hospital
              <br />
              workspace<span>.</span>
            </h1>
            <p>Appointments, patient registration and doctor transfers across your branches.</p>
          </div>
          <Clinician />
        </div>
        <div className="signin">
          <form onSubmit={signIn}>
            <h2>Welcome back</h2>
            <p>Sign in with your hospital account.</p>
            <label>
              Email address
              <span className="icon-input">
                <Mail />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="you@hospital.org"
                  required
                />
              </span>
            </label>
            <label>
              Password
              <span className="icon-input">
                <LockKeyhole />
                <input
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => toggle(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button className="w-full h-12 mt-6" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight />
            </Button>
            {demo && (
              <aside className="credentials">
                <strong>Local demo</strong>
                <p>Choose an account to fill in the form. All records are fictional.</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ["Super Admin", "admin"],
                    ["Dr. Asha", "asha"],
                    ["Dr. Kavin", "kavin"],
                  ].map(([label, id]) => (
                    <Button
                      type="button"
                      key={id}
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEmail(id + "@example.test");
                        setPassword("Careflow-Demo-27");
                        fail("");
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </aside>
            )}
          </form>
        </div>
      </section>
    </main>
  );
}
