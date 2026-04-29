require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.warn(
    'WARNING: JWT_SECRET environment variable is not set. ' +
    'Using an insecure default — set JWT_SECRET in production.'
  );
}

module.exports = {
  JWT_SECRET: JWT_SECRET || 'supersecretjwtkey',
};
