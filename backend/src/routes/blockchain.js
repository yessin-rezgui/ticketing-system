const express = require('express');
const { getEvents } = require('../services/blockchain');

const router = express.Router();

// GET /api/blockchain/logs/:ticketId - get blockchain logs for a ticket
router.get('/logs/:ticketId', async (req, res) => {
  const { ticketId } = req.params;
  try {
    const logs = await getEvents(parseInt(ticketId, 10));
    return res.json({ ticketId: parseInt(ticketId, 10), logs });
  } catch (err) {
    console.error('Blockchain get logs error:', err);
    return res.status(500).json({ error: 'Failed to retrieve blockchain logs' });
  }
});

module.exports = router;
