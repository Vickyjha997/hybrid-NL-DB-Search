// src/middleware/apiKeyAuth.js

/**
 * Middleware to verify API key from request headers
 * Expects API key in X-API-Key header or Authorization: Bearer <token>
 */
export function apiKeyAuth(req, res, next) {
  const apiKey = process.env.HYBRIDSEARCH_ACCESS_API_TOKEN;

  // Check if API key is configured
  if (!apiKey) {
    console.error("⚠️ HYBRIDSEARCH_ACCESS_API_TOKEN not configured in environment");
    return res.status(500).json({ 
      error: "API authentication not configured" 
    });
  }

  // Try to get API key from headers
  // Support both X-API-Key header and Authorization Bearer token
  const providedKey = 
    req.headers['x-api-key'] || 
    req.headers['X-API-Key'] ||
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') 
      ? req.headers.authorization.substring(7) 
      : null);

  // Verify the API key
  if (!providedKey) {
    return res.status(401).json({ 
      error: "API key required. Please provide X-API-Key header or Authorization: Bearer <token>" 
    });
  }

  if (providedKey !== apiKey) {
    return res.status(403).json({ 
      error: "Invalid API key" 
    });
  }

  // API key is valid, proceed to next middleware
  next();
}

