const express = require('express');
const { sequelize } = require('../models');

const router = express.Router();

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

//  ENSURE TABLE EXISTS 
(async () => {
  try {
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS meeting_minutes (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        title           VARCHAR(255) NOT NULL,
        date            DATE NOT NULL,
        venue           VARCHAR(255),
        chair           VARCHAR(255),
        attendees       TEXT,
        agenda          TEXT,
        body            TEXT,
        next_meeting_date DATE,
        secretary       VARCHAR(255),
        created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    console.log('[minutes] Table ready.');
  } catch (e) {
    console.error('[minutes] Table init error:', e.message);
  }
})();

async function listMinutes(req, res) {
  try {
    const rows = await sequelize.query(
      `SELECT id, title, date, venue, chair, attendees, agenda, body,
              next_meeting_date, secretary, created_at
       FROM meeting_minutes
       ORDER BY date DESC, id DESC`,
      { type: sequelize.QueryTypes.SELECT }
    );
    return ok(res, rows);
  } catch (e) {
    console.error('[minutes/list]', e);
    return fail(res, 500, 'Error fetching minutes');
  }
}

//  GET /api/minutes and /api/minutes/list
router.get('/', listMinutes);
router.get('/list', listMinutes);

//  POST /api/minutes/save 
router.post('/save', async (req, res) => {
  try {
    const {
      title, date, venue, chair, attendees,
      agenda, body, next_meeting_date, secretary
    } = req.body || {};

    if (!title || !date || !body) {
      return fail(res, 400, 'Missing required fields: title, date, body');
    }

    const [result] = await sequelize.query(
      `INSERT INTO meeting_minutes
         (title, date, venue, chair, attendees, agenda, body, next_meeting_date, secretary)
       VALUES
         (:title, :date, :venue, :chair, :attendees, :agenda, :body, :next_meeting_date, :secretary)`,
      {
        type: sequelize.QueryTypes.INSERT,
        replacements: {
          title:             String(title),
          date:              String(date),
          venue:             String(venue  || ''),
          chair:             String(chair  || ''),
          attendees:         String(attendees || ''),
          agenda:            String(agenda  || ''),
          body:              String(body),
          next_meeting_date: next_meeting_date || null,
          secretary:         String(secretary || '')
        }
      }
    );

    return ok(res, { id: result, title, date });
  } catch (e) {
    console.error('[minutes/save]', e);
    return fail(res, 500, 'Error saving minutes');
  }
});

//  DELETE /api/minutes/delete/:id 
router.delete('/delete/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return fail(res, 400, 'Invalid id');

    await sequelize.query(
      `DELETE FROM meeting_minutes WHERE id = :id`,
      { type: sequelize.QueryTypes.DELETE, replacements: { id } }
    );

    return ok(res, { deleted: true, id });
  } catch (e) {
    console.error('[minutes/delete]', e);
    return fail(res, 500, 'Error deleting minute record');
  }
});

//  GET /api/minutes/:id  (single record) 
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return fail(res, 400, 'Invalid id');

    const rows = await sequelize.query(
      `SELECT * FROM meeting_minutes WHERE id = :id LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { id } }
    );

    if (!rows.length) return fail(res, 404, 'Record not found');
    return ok(res, rows[0]);
  } catch (e) {
    console.error('[minutes/:id]', e);
    return fail(res, 500, 'Error fetching minute record');
  }
});

module.exports = router;
