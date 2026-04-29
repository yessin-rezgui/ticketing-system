const express = require('express');
const pool = require('../db');
const { authenticate } = require('../middleware/auth');
const { generateQRCode } = require('../services/qrcode');
const { logEvent } = require('../services/blockchain');

const router = express.Router();

// GET /api/tickets/my - get authenticated user's tickets
router.get('/my', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.*, s.seat_number, s.event_id, e.name AS event_name, e.start_time, e.end_time
       FROM tickets t
       JOIN seats s ON t.seat_id = s.id
       JOIN events e ON s.event_id = e.id
       WHERE t.user_id = $1
       ORDER BY t.purchase_time DESC`,
      [req.user.id]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('Get my tickets error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/tickets/purchase - purchase a ticket for a seat
router.post('/purchase', authenticate, async (req, res) => {
  const { seatId } = req.body;
  if (!seatId) {
    return res.status(400).json({ error: 'seatId is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the seat row to prevent double booking
    const seatResult = await client.query(
      'SELECT s.*, e.start_time, e.end_time, e.id AS event_id FROM seats s JOIN events e ON s.event_id = e.id WHERE s.id = $1 FOR UPDATE',
      [seatId]
    );

    if (seatResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Seat not found' });
    }

    const seat = seatResult.rows[0];

    if (seat.status !== 'AVAILABLE') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Seat is not available' });
    }

    // Enforce: no purchase after event start
    if (new Date() >= new Date(seat.start_time)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot purchase ticket after event has started' });
    }

    // Mark seat as SOLD
    await client.query("UPDATE seats SET status = 'SOLD' WHERE id = $1", [seatId]);

    // Create ticket
    const ticketResult = await client.query(
      'INSERT INTO tickets (seat_id, user_id, user_name, status) VALUES ($1, $2, $3, $4) RETURNING *',
      [seatId, req.user.id, req.user.username, 'VALID']
    );
    const ticket = ticketResult.rows[0];

    await client.query('COMMIT');

    // Generate QR code (after commit so ticket exists)
    const qrPayload = JSON.stringify({
      ticketId: ticket.id,
      seatId: seat.id,
      seatNumber: seat.seat_number,
      eventId: seat.event_id,
      userId: req.user.id,
    });
    const qrCode = await generateQRCode(qrPayload);

    // Log to blockchain (non-blocking, resilient)
    logEvent(ticket.id, 'SOLD').catch((err) =>
      console.error('Blockchain log error (purchase):', err)
    );

    // Emit real-time seat update via Socket.IO
    const io = req.app.get('io');
    if (io) {
      io.to(`event_${seat.event_id}`).emit('seat_updated', {
        seatId: seat.id,
        seatNumber: seat.seat_number,
        status: 'SOLD',
      });
    }

    return res.status(201).json({ ticket, qrCode });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Purchase ticket error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// GET /api/tickets/:id/qr - regenerate QR code for a ticket
router.get('/:id/qr', authenticate, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT t.*, s.seat_number, s.event_id FROM tickets t
       JOIN seats s ON t.seat_id = s.id
       WHERE t.id = $1`,
      [id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const ticket = result.rows[0];

    // Users may only access their own tickets (admins can access any)
    if (req.user.role !== 'ADMIN' && ticket.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const qrPayload = JSON.stringify({
      ticketId: ticket.id,
      seatId: ticket.seat_id,
      seatNumber: ticket.seat_number,
      eventId: ticket.event_id,
      userId: ticket.user_id,
    });
    const qrCode = await generateQRCode(qrPayload);
    return res.json({ ticketId: ticket.id, qrCode });
  } catch (err) {
    console.error('Get QR error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/tickets/:id/validate - validate a ticket (mark as USED)
router.post('/:id/validate', authenticate, async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      'SELECT * FROM tickets WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const ticket = result.rows[0];

    if (ticket.status !== 'VALID') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Ticket cannot be validated (current status: ${ticket.status})`,
      });
    }

    await client.query("UPDATE tickets SET status = 'USED' WHERE id = $1", [id]);
    await client.query('COMMIT');

    // Log to blockchain (non-blocking, resilient)
    logEvent(ticket.id, 'USED').catch((err) =>
      console.error('Blockchain log error (validate):', err)
    );

    return res.json({ message: 'Ticket validated successfully', ticketId: ticket.id, status: 'USED' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Validate ticket error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

module.exports = router;
