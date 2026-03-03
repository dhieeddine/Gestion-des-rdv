const jwt = require('jsonwebtoken');

// In-memory token blacklist (pour le logout)
const tokenBlacklist = new Set();

const JWT_SECRET = process.env.JWT_SECRET || 'medicare_jwt_super_secret_key_2026';

// Fonction pour blacklister un token
const blacklistToken = (token) => {
  tokenBlacklist.add(token);
  // Nettoyer après 24h pour éviter les fuites de mémoire
  setTimeout(() => tokenBlacklist.delete(token), 24 * 60 * 60 * 1000);
};

/**
 * Authentication middleware for API Gateway
 * Validates JWT tokens and attaches user info to request
 */
const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ 
        error: 'Authentication required',
        message: 'Please provide a valid Bearer token'
      });
    }

    const token = authHeader.split(' ')[1];

    // Check if token is blacklisted (for logout functionality)
    if (tokenBlacklist.has(token)) {
      return res.status(401).json({ 
        error: 'Token revoked',
        message: 'This token has been revoked'
      });
    }

    // Verify JWT
    const decoded = jwt.verify(token, JWT_SECRET);

    // Attach user info to request
    req.user = {
      id: decoded.sub || decoded.userId,
      email: decoded.email,
      role: decoded.role,
      firstName: decoded.firstName,
      lastName: decoded.lastName
    };

    // Forward original authorization header
    req.headers['x-forwarded-authorization'] = authHeader;

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        error: 'Token expired',
        message: 'Your session has expired, please login again'
      });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ 
        error: 'Invalid token',
        message: 'The provided token is invalid'
      });
    }
    console.error('Auth middleware error:', error);
    return res.status(500).json({ 
      error: 'Authentication error',
      message: 'An error occurred during authentication'
    });
  }
};

/**
 * Role-based access control middleware
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: 'Access denied',
        message: `This action requires one of the following roles: ${roles.join(', ')}`
      });
    }
    next();
  };
};

module.exports = authMiddleware;
module.exports.requireRole = requireRole;
module.exports.blacklistToken = blacklistToken;
