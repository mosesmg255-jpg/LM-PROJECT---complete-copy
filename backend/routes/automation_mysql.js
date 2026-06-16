const express = require('express');
const { sequelize } = require('../models');

const router = express.Router();

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

// GET /api/automation/admins
router.get('/admins', async (req, res) => {
  try {
    const rows = await sequelize.query(
      `SELECT id, email, registered_at FROM automation_admins ORDER BY registered_at ASC`,
      { type: sequelize.QueryTypes.SELECT }
    );
    return ok(res, rows);
  } catch (e) {
    console.error('[automation/admins]', e);
    return fail(res, 500, 'Error fetching admins');
  }
});

// POST /api/automation/admins/add
// body: { email }
router.post('/admins/add', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return fail(res, 400, 'Missing email');

    await sequelize.query(
      `INSERT IGNORE INTO automation_admins (email) VALUES (:email)`,
      { type: sequelize.QueryTypes.INSERT, replacements: { email: String(email).trim() } }
    );
    return ok(res, { email });
  } catch (e) {
    console.error('[automation/admins/add]', e);
    return fail(res, 500, 'Error adding admin');
  }
});

// DELETE /api/automation/admins/delete
// body: { email }
router.delete('/admins/delete', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return fail(res, 400, 'Missing email');

    await sequelize.query(
      `DELETE FROM automation_admins WHERE email = :email`,
      { type: sequelize.QueryTypes.DELETE, replacements: { email: String(email) } }
    );
    return ok(res, { deleted: true });
  } catch (e) {
    console.error('[automation/admins/delete]', e);
    return fail(res, 500, 'Error deleting admin');
  }
});

// GET /api/automation/meetings
router.get('/meetings', async (req, res) => {
  try {
    const rows = await sequelize.query(
      `SELECT id, title, meeting_date, meeting_time, location, platform, target_group, subsidiary_slug, created_at
       FROM scheduled_meetings ORDER BY created_at DESC`,
      { type: sequelize.QueryTypes.SELECT }
    );
    return ok(res, rows);
  } catch (e) {
    console.error('[automation/meetings]', e);
    return fail(res, 500, 'Error fetching meetings');
  }
});

// POST /api/automation/meetings/create
// body: { title, meeting_date, meeting_time, location, platform, target_group, subsidiary_slug }
router.post('/meetings/create', async (req, res) => {
  try {
    const { title, meeting_date, meeting_time, location, platform, target_group, subsidiary_slug } = req.body || {};
    if (!title || !meeting_date || !meeting_time) return fail(res, 400, 'Missing required meeting fields');

    const [result] = await sequelize.query(
      `INSERT INTO scheduled_meetings
         (title, meeting_date, meeting_time, location, platform, target_group, subsidiary_slug)
       VALUES (:title, :meeting_date, :meeting_time, :location, :platform, :target_group, :subsidiary_slug)`,
      {
        type: sequelize.QueryTypes.INSERT,
        replacements: {
          title: String(title),
          meeting_date: String(meeting_date),
          meeting_time: String(meeting_time),
          location: String(location || ''),
          platform: String(platform || 'Email Engine'),
          target_group: String(target_group || 'all'),
          subsidiary_slug: String(subsidiary_slug || 'eldoret_main')
        }
      }
    );

    return ok(res, { id: result, title });
  } catch (e) {
    console.error('[automation/meetings/create]', e);
    return fail(res, 500, 'Error creating meeting');
  }
});

module.exports = router;
