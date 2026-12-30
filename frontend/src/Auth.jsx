
import { useState } from "react";
import axios from "axios";
import "./index.css";
import ThemeToggle from "./ThemeToggle";

const doctorSpecialties = [
  "Cardiology",
  "Dermatology",
  "General Medicine",
  "Pediatrics",
  "Neurology",
  "Orthopedics",
  "Gynecology",
  "Obstetrics",
  "Ophthalmology",
  "Dentistry",
  "Psychiatry",
  "ENT",
  "Oncology",
  "Urology",
  "Nephrology",
  "Gastroenterology",
  "Pulmonology",
  "Endocrinology",
  "Rheumatology",
  "Hematology",
  "Physiotherapy",
  "Nutrition & Dietetics",
  "Radiology",
  "Anesthesiology",
  "Infectious Diseases",
  "Emergency Medicine",
];

function Auth({ onClose, onLogin, initialMode = 'register' }) {
  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "patient",
    specialty: "",
  });
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setMessageType("success");
    setLoading(true);

    try {
      const endpoint = isLogin
        ? "/api/auth/login"
        : "/api/auth/register";

      const payload = {
        email: form.email.trim(),
        password: form.password,
      };
      if (!isLogin) {
        payload.name = form.name.trim();
        payload.role = form.role;
        if (form.role === "doctor") {
          payload.specialty = form.specialty === "__custom__"
            ? form.customSpecialty.trim()
            : form.specialty;
        }
      }
      const response = await axios.post(endpoint, payload);

      setMessage(response.data.message || "Success!");

      if (isLogin && response.data.user && response.data.token) {
        localStorage.setItem("medicare-user", JSON.stringify(response.data.user));
        localStorage.setItem("medicare-token", response.data.token);

        onLogin?.(response.data.user, response.data.token);
      }
    } catch (error) {
      setMessageType("error");
      setMessage(
        error.response?.data?.message ||
        "Request failed. Check that the backend is running."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-toolbar">
          <ThemeToggle />
        </div>
        <button type="button" onClick={onClose}>
          ← Back to Home
        </button>

        <h1>{isLogin ? "Welcome Back" : "Create Your Account"}</h1>
        <p>
          {isLogin
            ? "Sign in to continue to MediCare."
            : "Join MediCare to manage your healthcare appointments."}
        </p>

        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <label>
              Full Name
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="Enter your full name"
                required
              />
            </label>
          )}

          <label>
            Email Address
            <input
              type="email"
              name="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              placeholder="Enter your email"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={form.password}
              onChange={handleChange}
              placeholder="Enter your password"
              minLength={8}
              required
            />
          </label>

          {!isLogin && (
            <label>
              Register As
              <select
                name="role"
                value={form.role}
                onChange={(event) => {
                  setForm((previous) => ({
                    ...previous,
                    specialty: "",
                    customSpecialty: "",
                    role: event.target.value,
                  }));
                }}
              >
                <option value="patient">Patient</option>
                <option value="doctor">Doctor</option>
              </select>
            </label>
          )}

          {!isLogin && form.role === "doctor" && (
            <label>
              Medical Specialty
              <select
                name="specialty"
                value={form.specialty}
                onChange={handleChange}
                required
              >
                <option value="">Choose your specialty</option>
                {doctorSpecialties.map((specialty) => (
                  <option key={specialty} value={specialty}>
                    {specialty}
                  </option>
                ))}
                <option value="__custom__">Other specialty</option>
              </select>
            </label>
          )}

          {!isLogin && form.role === "doctor" && form.specialty === "__custom__" && (
            <label>
              Enter Medical Specialty
              <input
                name="customSpecialty"
                value={form.customSpecialty || ""}
                onChange={handleChange}
                placeholder="Enter your specialty"
                minLength={2}
                maxLength={100}
                required
              />
            </label>
          )}

          <button type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : isLogin
              ? "Login"
              : "Create Account"}
          </button>
        </form>

        {message && (
          <p role={messageType === "error" ? "alert" : "status"}>{message}</p>
        )}

        <p>
          {isLogin ? "New to MediCare? " : "Already have an account? "}
          <button
            type="button"
            onClick={() => {
              setIsLogin(!isLogin);
              setMessage("");
              setMessageType("success");
            }}
          >
            {isLogin ? "Register" : "Login"}
          </button>
        </p>
      </div>
    </div>
  );
}

export default Auth;
