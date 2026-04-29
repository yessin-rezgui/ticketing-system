require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const eventRoutes = require('./routes/events');
const seatRoutes = require('./routes/seats');
const ticketRoutes = require('./routes/tickets');
const blockchainRoutes = require('./routes/blockchain');

const { initBlockchain } = require('./services/blockchain');
const { startCronJobs } = require('./services/cron');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);

// Socket.IO with CORS open for all origins
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// Make io accessible in route handlers via app.get('io')
app.set('io', io);

app.use(cors());
app.use(express.json());

// Rate limiters
const defaultLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// Apply default rate limit to all routes
app.use(defaultLimiter);

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/seats', seatRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/blockchain', blockchainRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Client joins a room for a specific event to receive seat updates
  socket.on('join_event', (eventId) => {
    socket.join(`event_${eventId}`);
    console.log(`Socket ${socket.id} joined room event_${eventId}`);
  });

  socket.on('leave_event', (eventId) => {
    socket.leave(`event_${eventId}`);
    console.log(`Socket ${socket.id} left room event_${eventId}`);
  });

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

// Start background jobs
startCronJobs();

// Attempt blockchain init (non-fatal if Ganache is unavailable)
initBlockchain().catch((err) =>
  console.error('Blockchain init error (ignored):', err.message)
);

server.listen(PORT, () => {
  console.log(`Ticketing system backend running on port ${PORT}`);
});

module.exports = { app, server };
