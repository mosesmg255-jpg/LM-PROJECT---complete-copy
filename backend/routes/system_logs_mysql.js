const express = require('express');
const { sequelize } = require('../models');

const router = express.Router();

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

// POST /api/logs/create
// body: { id, message, timestamp_str }
router.post('/create', async (req, res) => {
  try {
    const { id, message, timestamp_str } = req.body || {};
    if (!id || !message) return fail(res, 400, 'Missing log fields');

    await sequelize.query(
      `INSERT IGNORE INTO system_logs (id, message, timestamp_str, created_at)
       VALUES (:id, :message, :timestamp_str, NOW())`,
      {
        type: sequelize.QueryTypes.INSERT,
        replacements: {
          id: String(id),
          message: String(message),
          timestamp_str: String(timestamp_str || new Date().toLocaleString())
        }
      }
    );

    return ok(res, { saved: true });
  } catch (e) {
    console.error('[logs/create]', e);
    return fail(res, 500, 'System error saving log');
  }
});

// GET /api/logs/all
router.get('/all', async (req, res) => {
  try {
    const rows = await sequelize.query(
      `SELECT id, message, timestamp_str FROM system_logs ORDER BY created_at DESC LIMIT 500`,
      { type: sequelize.QueryTypes.SELECT }
    );
    return ok(res, rows);
  } catch (e) {
    console.error('[logs/all]', e);
    return fail(res, 500, 'System error fetching logs');
  }
});

// DELETE /api/logs/delete
// body: { ids: [...] }  - delete only selected
router.delete('/delete', async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!ids || !Array.isArray(ids) || ids.length === 0) return fail(res, 400, 'Missing ids');

    const placeholders = ids.map(() => '?').join(',');
    await sequelize.query(
      `DELETE FROM system_logs WHERE id IN (${placeholders})`,
      { type: sequelize.QueryTypes.DELETE, replacements: ids }
    );
    return ok(res, { deleted: ids.length });
  } catch (e) {
    console.error('[logs/delete]', e);
    return fail(res, 500, 'System error deleting logs');
  }
});

// DELETE /api/logs/keep
// body: { ids: [...] }  - keep only selected, delete all others
router.delete('/keep', async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      // Keep nothing = delete all
      await sequelize.query(`DELETE FROM system_logs`, { type: sequelize.QueryTypes.DELETE });
      return ok(res, { kept: 0 });
    }
    const placeholders = ids.map(() => '?').join(',');
    await sequelize.query(
      `DELETE FROM system_logs WHERE id NOT IN (${placeholders})`,
      { type: sequelize.QueryTypes.DELETE, replacements: ids }
    );
    return ok(res, { kept: ids.length });
  } catch (e) {
    console.error('[logs/keep]', e);
    return fail(res, 500, 'System error keeping logs');
  }
});

module.exports = router;
