const QRCode = require('qrcode');

/**
 * Generate a QR code as a base64 data URL from a string payload.
 * @param {string} payload - The data to encode in the QR code.
 * @returns {Promise<string>} Base64 data URL (data:image/png;base64,...)
 */
async function generateQRCode(payload) {
  return QRCode.toDataURL(payload, { errorCorrectionLevel: 'M' });
}

module.exports = { generateQRCode };
