const express = require('express');
const pool = require('../db');

const router = express.Router();

// GET /api/seats/:eventId - list seats for an event
router.get('/:eventId', async (req, res) => {
  const { eventId } = req.params;
  try {
    const eventCheck = await pool.query('SELECT id FROM events WHERE id = $1', [eventId]);
    if (eventCheck.rowCount === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const result = await pool.query(
      'SELECT * FROM seats WHERE event_id = $1 ORDER BY seat_number ASC',
      [eventId]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('List seats error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
