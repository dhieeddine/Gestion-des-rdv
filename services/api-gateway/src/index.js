const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');
const authMiddleware = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// ===========================================
// MIDDLEWARE
// ===========================================
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  credentials: true
}));
app.use(compression());
app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));

// Global rate limiter (in-memory)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // limit each IP to 1000 requests per windowMs
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});
app.use(globalLimiter);

// Strict rate limiter for auth endpoints (in-memory)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many authentication attempts, please try again later.' }
});

// ===========================================
// HEALTH CHECK
// ===========================================
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

// ===========================================
// SERVICE PROXIES
// ===========================================
const serviceUrls = {
  auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
  doctor: process.env.DOCTOR_SERVICE_URL || 'http://localhost:3002',
  appointment: process.env.APPOINTMENT_SERVICE_URL || 'http://localhost:3003'
};

// Auth Service Proxy (public routes)
app.use('/api/auth', authLimiter, createProxyMiddleware({
  target: serviceUrls.auth,
  changeOrigin: true,
  pathRewrite: { '^/api/auth': '/api/auth' },
  onError: (err, req, res) => {
    console.error('Auth Service Error:', err.message);
    res.status(503).json({ error: 'Auth service unavailable' });
  }
}));

// Doctor Service Proxy
app.use('/api/doctors', createProxyMiddleware({
  target: serviceUrls.doctor,
  changeOrigin: true,
  pathRewrite: { '^/api/doctors': '/api/doctors' },
  onError: (err, req, res) => {
    console.error('Doctor Service Error:', err.message);
    res.status(503).json({ error: 'Doctor service unavailable' });
  }
}));

// Appointment Service Proxy (requires authentication)
app.use('/api/appointments', authMiddleware, createProxyMiddleware({
  target: serviceUrls.appointment,
  changeOrigin: true,
  pathRewrite: { '^/api/appointments': '/api/appointments' },
  onProxyReq: (proxyReq, req) => {
    // Forward user info from JWT
    if (req.user) {
      proxyReq.setHeader('X-User-Id', req.user.id);
      proxyReq.setHeader('X-User-Role', req.user.role);
      proxyReq.setHeader('X-User-Email', req.user.email);
    }
  },
  onError: (err, req, res) => {
    console.error('Appointment Service Error:', err.message);
    res.status(503).json({ error: 'Appointment service unavailable' });
  }
}));

// ===========================================
// ERROR HANDLING
// ===========================================
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error('Gateway Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ===========================================
// START SERVER
// ===========================================
app.listen(PORT, () => {
  console.log(`🚀 API Gateway running on port ${PORT}`);
  console.log(`📡 Auth Service: ${serviceUrls.auth}`);
  console.log(`📡 Doctor Service: ${serviceUrls.doctor}`);
  console.log(`📡 Appointment Service: ${serviceUrls.appointment}`);
});

module.exports = app;
