const express = require('express');
const pool = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/events - list all events
router.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM events ORDER BY start_time ASC');
    return res.json(result.rows);
  } catch (err) {
    console.error('List events error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/events - create event (admin only)
router.post('/', authenticate, requireAdmin, async (req, res) => {
  const { name, start_time, end_time, capacity } = req.body;
  if (!name || !start_time || !end_time || !capacity) {
    return res.status(400).json({ error: 'name, start_time, end_time, and capacity are required' });
  }
  if (parseInt(capacity, 10) < 1) {
    return res.status(400).json({ error: 'capacity must be at least 1' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventResult = await client.query(
      'INSERT INTO events (name, start_time, end_time, capacity) VALUES ($1, $2, $3, $4) RETURNING *',
      [name, start_time, end_time, parseInt(capacity, 10)]
    );
    const event = eventResult.rows[0];

    // Auto-generate seats 1..capacity
    const seatValues = [];
    const seatParams = [];
    for (let i = 1; i <= event.capacity; i++) {
      seatValues.push(`($${(i - 1) * 2 + 1}, $${(i - 1) * 2 + 2})`);
      seatParams.push(event.id, i);
    }
    await client.query(
      `INSERT INTO seats (event_id, seat_number) VALUES ${seatValues.join(', ')}`,
      seatParams
    );

    await client.query('COMMIT');
    return res.status(201).json(event);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Create event error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// DELETE /api/events/:id - delete event (admin only)
router.delete('/:id', authenticate, requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('DELETE FROM events WHERE id = $1 RETURNING id', [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    return res.json({ message: 'Event deleted', id: parseInt(id, 10) });
  } catch (err) {
    console.error('Delete event error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
