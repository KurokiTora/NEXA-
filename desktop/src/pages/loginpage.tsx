import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { api, setToken } from "../lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!email.trim() || !password.trim()) {
      setError("Please enter your email and password.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const session = await api.login(email.trim(), password);
      setToken(session.accessToken);
      navigate("/dashboard");
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Login failed. Please check your email and password."
      );
    } finally {
      setLoading(false);
    }
  }


return (
  <main className="login-page">
    <section className="login-form-panel">
      <form className="login-form" onSubmit={handleSubmit}>
        <div className="login-logo">
          <img src="/asset/image/Nexa_Logo.png" alt="NEXA Logo" />
        </div>

        <p className="section-eyebrow">WELCOME BACK</p>
        <h2>Sign in to NEXA</h2>
        <p className="login-description">
          Enter your account details to continue.
        </p>

        <label htmlFor="login-email">Email Address</label>
        <div className="login-input-wrap">
          <Mail size={18} />
          <input
            id="login-email"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <label htmlFor="login-password">Password</label>
        <div className="login-input-wrap">
          <LockKeyhole size={18} />
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="login-password-toggle"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>

        {error && <p className="login-error">{error}</p>}

        <div className="login-options">
          <label className="login-remember">
            <input type="checkbox" />
            Remember me
          </label>

          <button
            type="button"
            className="login-link-button"
            onClick={() => navigate("/login")}
          >
            Forgot password?
          </button>
        </div>

        <button type="submit" className="login-submit" disabled={loading}>
          Sign In
        </button>

        <p className="login-disclaimer">
          By signing in, you agree to the platform&apos;s terms and policies.
        </p>
      </form>
    </section>
  </main>
);
}