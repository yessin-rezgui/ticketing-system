const cron = require('node-cron');
const pool = require('../db');

/**
 * Start the background cron job that expires tickets for ended events.
 * Runs every minute. Updates tickets to 'EXPIRED' where the event end_time
 * has passed and the ticket is still 'VALID'.
 */
function startCronJobs() {
  cron.schedule('* * * * *', async () => {
    try {
      const result = await pool.query(
        `UPDATE tickets
         SET status = 'EXPIRED'
         FROM seats s
         JOIN events e ON s.event_id = e.id
         WHERE tickets.seat_id = s.id
           AND e.end_time < NOW()
           AND tickets.status = 'VALID'
         RETURNING tickets.id`
      );
      if (result.rowCount > 0) {
        console.log(`Cron: expired ${result.rowCount} ticket(s).`);
      }
    } catch (err) {
      console.error('Cron expire tickets error:', err);
    }
  });

  console.log('Cron job started: ticket expiry check every minute.');
}

module.exports = { startCronJobs };
