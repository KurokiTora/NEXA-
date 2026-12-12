import { API_BASE } from "../lib/api";

// Uses VITE_API_BASE_URL (see .env) and falls back to http://localhost:3000.
const API_BASE_URL = `${API_BASE}/api`;

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Content-Type", "application/json");

  // Get authentication token
  const token = localStorage.getItem("nexa_token");

  // Attach token to request
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "API request failed.");
  }

  return result as T;
}

export default API_BASE_URL;