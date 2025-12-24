import axios from "axios";

const API = axios.create({
  baseURL: "http://localhost:3000/api/", // your backend
});

// Get API key from environment variable (Vite uses VITE_ prefix)
// Fallback to empty string if not set (will cause auth error, which is expected)
const API_KEY = import.meta.env.VITE_HYBRIDSEARCH_ACCESS_API_TOKEN || '';

// Add API key to all axios requests via interceptor
API.interceptors.request.use((config) => {
  if (API_KEY) {
    config.headers['X-API-Key'] = API_KEY;
  }
  return config;
});

// Helper function to get headers with API key for fetch requests
function getHeaders() {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (API_KEY) {
    headers['X-API-Key'] = API_KEY;
  }
  return headers;
}

// Session management - store session_id in localStorage
const SESSION_STORAGE_KEY = "hybrid_search_session_id";

export function getSessionId() {
  return localStorage.getItem(SESSION_STORAGE_KEY);
}

export function setSessionId(sessionId) {
  if (sessionId) {
    localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  }
}

export function clearSession() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

export async function analyzeQuestion(question, stream = false) {
  const sessionId = getSessionId();
  
  if (stream) {
    // Return a readable stream for SSE
    const response = await fetch(`${API.defaults.baseURL}analyze`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        question,
        session_id: sessionId || undefined,
        stream: true
      })
    });

    return response.body;
  } else {
    const res = await API.post("/analyze", { 
      question,
      session_id: sessionId || undefined,
      stream: false
    });
    
    // Store session_id from response if provided
    if (res.data.session_id) {
      setSessionId(res.data.session_id);
    }
    
    return res.data;
  }
}

export async function askQuestion(question, analysisThoughts = '', stream = false) {
  const sessionId = getSessionId();
  
  if (stream) {
    // Return a readable stream for SSE
    const response = await fetch(`${API.defaults.baseURL}search`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        question,
        session_id: sessionId || undefined,
        analysisThoughts: analysisThoughts,
        stream: true
      })
    });

    return response.body;
  } else {
    const res = await API.post("/search", { 
      question,
      session_id: sessionId || undefined,
      analysisThoughts: analysisThoughts // Pass analysis thoughts for SQL generation
    });
    
    // Store session_id from response if provided
    if (res.data.session_id) {
      setSessionId(res.data.session_id);
    }
    
    return res.data;
  }
}
