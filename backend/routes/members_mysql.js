const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { Member, sequelize } = require('../models');
const logger = require('../logger');

const router = express.Router();

function ok(res, data) {
  return res.json({ status: 'success', message: 'OK', data });
}

function fail(res, statusCode, message, data = null) {
  return res.status(statusCode).json({ status: 'fail', message, data });
}

function toMemberDTO(m) {
  return {
    id: String(m.id),
    full_name: m.full_name,
    name: m.full_name,
    email: m.email,
    phone: m.phone,
    status: m.status ?? 'approved',
    approved: m.approved ?? true
  };
}

function toPlainApprovedDTO(row) {
  return {
    id: String(row.id),
    full_name: row.full_name,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    status: 'approved',
    approved: true
  };
}

function toPlainDeniedDTO(row) {
  return {
    id: String(row.id),
    full_name: row.full_name,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    status: 'denied',
    approved: false
  };
}

(async () => {
  try {
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS deleted_members (
        id INT AUTO_INCREMENT PRIMARY KEY,
        original_member_id INT NULL,
        full_name VARCHAR(100) NOT NULL,
        email VARCHAR(150) NOT NULL,
        phone VARCHAR(50) DEFAULT '',
        password VARCHAR(255) DEFAULT NULL,
        status VARCHAR(50) DEFAULT 'approved',
        approved TINYINT(1) NOT NULL DEFAULT 0,
        loanAmount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
        savingsAmount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
        admin_id VARCHAR(50) DEFAULT NULL,
        admin_phone VARCHAR(50) DEFAULT NULL,
        admin_email VARCHAR(150) DEFAULT NULL,
        admin_name VARCHAR(100) DEFAULT NULL,
        deleted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        deleted_by VARCHAR(100) DEFAULT 'admin',
        restored_at DATETIME NULL,
        restore_count INT NOT NULL DEFAULT 0
      ) ENGINE=InnoDB;
    `);
  } catch (e) {
    console.error('[members_mysql] ensure deleted_members table:', e.message);
  }
})();

/**
 * MySQL DDL (ADD THESE TABLES; keep existing `members` workflow intact)
 *
 * CREATE TABLE approved_members (
 *   id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 *   full_name VARCHAR(100) NOT NULL,
 *   email VARCHAR(150) NOT NULL UNIQUE,
 *   phone VARCHAR(50) NOT NULL DEFAULT '',
 *   verified_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
 * ) ENGINE=InnoDB;
 *
 * CREATE TABLE denied_access (
 *   id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 *   full_name VARCHAR(100) NOT NULL,
 *   email VARCHAR(150) NOT NULL,
 *   phone VARCHAR(50) NOT NULL DEFAULT '',
 *   denied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 *   restriction_reason VARCHAR(255) NOT NULL DEFAULT 'Admin denied'
 * ) ENGINE=InnoDB;
 */

// Ensure transaction_pin column exists
(async () => {
  try {
    await sequelize.query(`ALTER TABLE members ADD COLUMN transaction_pin VARCHAR(255) NULL`);
  } catch(e) {
    // Ignore if column already exists
  }
})();

// POST /api/members/create
// { full_name, email, phone, password, pin }
router.post('/create', async (req, res) => {
  const start = process.hrtime();
  try {
    const { full_name, email, phone, password, pin } = req.body || {};
    const session = req.headers['x-session-id'] || req.headers['x-sessionid'] || (req.headers.authorization ? 'tok:'+String(req.headers.authorization).slice(0,12) : '');
    const ipRaw = req.ip || req.connection && req.connection.remoteAddress || req.socket && req.socket.remoteAddress || '';
    const enc_ip = logger.hashIP(ipRaw);

    if (!full_name || !email || !password || !pin) {
      const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      logger.log('members.create.fail', { reason: 'missing_fields', duration_ms: ms, session, route: req.originalUrl, enc_ip });
      return fail(res, 400, 'Missing required fields including security PIN');
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existingPending = await Member.findOne({ where: { email: normalizedEmail } });
    const existingApproved = await sequelize.query(
      `SELECT id FROM approved_members WHERE email = :email LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { email: normalizedEmail } }
    );

    if (existingPending || (existingApproved && existingApproved.length > 0)) {
      const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      logger.log('members.create.fail', { reason: 'exists', email: normalizedEmail, duration_ms: ms, session, route: req.originalUrl, enc_ip });
      return fail(res, 409, 'Member with that email already exists');
    }

    const password_hash = await bcrypt.hash(String(password), 10);
    const pin_hash = await bcrypt.hash(String(pin), 10);

    const member = await Member.create({
      full_name,
      email: String(email).toLowerCase().trim(),
      phone: phone ? String(phone) : '',
      password_hash,
      transaction_pin: pin_hash,
      status: 'pending',
      approved: false
    });

    const diff = process.hrtime(start);
    const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
    logger.log('members.create.success', { full_name, email, duration_ms: ms, session, route: req.originalUrl, enc_ip });

    return ok(res, toMemberDTO(member));
  } catch (e) {
    const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
    logger.log('members.create.error', { error: String(e.message || e), duration_ms: ms, session, route: req.originalUrl, enc_ip });
    return fail(res, 500, 'System error creating member');
  }
});

// POST /api/members/login
// { identifier, password }
router.post('/login', async (req, res) => {
  const start = process.hrtime();
  try {
    const { identifier, password } = req.body || {};
    const session = req.headers['x-session-id'] || req.headers['x-sessionid'] || (req.headers.authorization ? 'tok:'+String(req.headers.authorization).slice(0,12) : '');
    const ipRaw = req.ip || req.connection && req.connection.remoteAddress || req.socket && req.socket.remoteAddress || '';
    const enc_ip = logger.hashIP(ipRaw);

    if (!identifier || !password) {
      const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      logger.log('members.login.fail', { reason: 'missing_credentials', duration_ms: ms, session, route: req.originalUrl, enc_ip });
      return fail(res, 400, 'Missing credentials');
    }

    const key = String(identifier).trim();
    const isEmail = key.includes('@');
    const normalizedEmail = isEmail ? key.toLowerCase() : null;

    // Search by email or full name only, not by numeric id.
    let foundMember = null;
    let isApprovedTable = false;

    if (normalizedEmail) {
      const approvedRows = await sequelize.query(
        `SELECT id, full_name, email, phone, password AS password_hash
         FROM approved_members
         WHERE email = :email
         LIMIT 1`,
        { type: sequelize.QueryTypes.SELECT, replacements: { email: normalizedEmail } }
      );
      if (approvedRows && approvedRows.length > 0) {
        foundMember = approvedRows[0];
        isApprovedTable = true;
      }
    } else {
      const approvedRowsByName = await sequelize.query(
        `SELECT id, full_name, email, phone, password AS password_hash
         FROM approved_members
         WHERE full_name = :key
         LIMIT 1`,
        { type: sequelize.QueryTypes.SELECT, replacements: { key: key } }
      );
      if (approvedRowsByName && approvedRowsByName.length > 0) {
        foundMember = approvedRowsByName[0];
        isApprovedTable = true;
      }
    }

    if (!foundMember) {
      let pendingMember = null;
      if (normalizedEmail) {
        pendingMember = await Member.findOne({ where: { email: normalizedEmail } });
      } else {
        pendingMember = await Member.findOne({ where: { full_name: key } });
      }
      if (pendingMember) {
        foundMember = pendingMember.toJSON();
      }
    }

    if (!foundMember) {
      const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      logger.log('members.login.fail', { reason: 'not_found', identifier, duration_ms: ms, session, route: req.originalUrl, enc_ip });
      return fail(res, 401, 'Invalid email/username or password');
    }

    const okPass = await bcrypt.compare(String(password), foundMember.password_hash);
    if (!okPass) {
      const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      logger.log('members.login.fail', { reason: 'bad_password', identifier, duration_ms: ms, session, route: req.originalUrl, enc_ip });
      return fail(res, 401, 'Invalid email/username or password');
    }

    const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
    logger.log('members.login.success', { identifier, duration_ms: ms, session, route: req.originalUrl, enc_ip });

    if (isApprovedTable) {
      return ok(res, toPlainApprovedDTO(foundMember));
    } else {
      return ok(res, {
        ...toMemberDTO(foundMember),
        status: foundMember.status,
        approved: false
      });
    }
  } catch (e) {
    const diff = process.hrtime(start); const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
    logger.log('members.login.error', { error: String(e.message || e), duration_ms: ms, ip: req.ip || req.connection.remoteAddress });
    return fail(res, 500, 'System error during login');
  }
});

// GET /api/members/view?id=...
router.get('/view', async (req, res) => {
  try {
    const id = req.query.id;
    if (!id) return fail(res, 400, 'Missing id');

    const approvedRows = await sequelize.query(
      `SELECT id, full_name, email, phone FROM approved_members WHERE id = :id LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { id: Number(id) } }
    );
    if (approvedRows && approvedRows.length > 0) {
      return ok(res, toPlainApprovedDTO(approvedRows[0]));
    }

    const member = await Member.findByPk(Number(id));
    if (!member) return fail(res, 404, 'Member not found');

    return ok(res, toMemberDTO(member));
  } catch (e) {
    return fail(res, 500, 'System error fetching member');
  }
});

// GET /api/members/all?status=approved|pending|denied
router.get('/all', async (req, res) => {
  try {
    const status = String(req.query.status || 'approved');
    const valid = ['approved', 'pending', 'denied'];
    if (!valid.includes(status)) return fail(res, 400, 'Invalid status');

    const members = await Member.findAll({ where: { status }, order: [['created_at', 'DESC']] });
    return ok(res, members.map(toMemberDTO));
  } catch (e) {
    return fail(res, 500, 'System error fetching members');
  }
});

// POST /api/members/approve
router.post('/approve', async (req, res) => {
  try {
    const { id } = req.body || {};
    if (!id) return fail(res, 400, 'Missing id');

    const member = await Member.findByPk(Number(id));
    if (!member) return fail(res, 404, 'Member not found');

    member.status = 'approved';
    member.approved = true;
    await member.save();

    return ok(res, toMemberDTO(member));
  } catch (e) {
    return fail(res, 500, 'System error approving member');
  }
});

/**
 * GET /api/members/dashboard-pools
 * Returns pending queue (from `members` where status='pending')
 * and approved/denied pools from raw tables.
 */
router.get('/dashboard-pools', async (req, res) => {
  try {
    const pending = await Member.findAll({
      where: { status: 'pending' },
      order: [['created_at', 'DESC']]
    });

    const approved = await sequelize.query(
      `SELECT id, full_name, email, phone, verified_at
       FROM approved_members
       ORDER BY verified_at DESC`,
      { type: sequelize.QueryTypes.SELECT }
    );

    const denied = await sequelize.query(
      `SELECT id, full_name, email, phone, denied_at, restriction_reason
       FROM denied_access
       ORDER BY denied_at DESC`,
      { type: sequelize.QueryTypes.SELECT }
    );

    return ok(res, {
      pending: pending.map(toMemberDTO),
      approved: (approved || []).map(toPlainApprovedDTO),
      denied: (denied || []).map(toPlainDeniedDTO)
    });
  } catch (e) {
    return fail(res, 500, 'System error fetching verification pools');
  }
});

/**
 * POST /api/members/process-approval
 * body: { id, action } where action is 'approve' | 'deny'
 *
 * ADDITIVE workflow (does not remove existing approve/reject endpoints).
 * - Approve: INSERT into approved_members and UPDATE `members` status='approved'
 * - Deny: INSERT into denied_access and UPDATE `members` status='denied'
 */
router.post('/process-approval', async (req, res) => {
  try {
    const { id, action } = req.body || {};
    if (!id) return fail(res, 400, 'Missing id');
    if (!action || !['approve', 'deny'].includes(String(action))) return fail(res, 400, 'Invalid action');

    const pendingMember = await Member.findByPk(Number(id));
    if (!pendingMember) return fail(res, 404, 'Member not found');
    if (pendingMember.status !== 'pending') {
      return fail(res, 400, 'Member is not in pending queue');
    }

    if (String(action) === 'approve') {
      // Get current admin info from session or use default
      const adminInfo = req.session?.user || { id: 'system', phone: '', email: '', name: 'System Admin' };
      
      const storedPassword = pendingMember.password_hash || pendingMember.password || '';

      // Try to insert with admin columns; if they don't exist, insert without them
      try {
        await sequelize.query(
          `INSERT INTO approved_members (full_name, email, phone, password, admin_id, admin_phone, admin_email, admin_name)
           VALUES (:full_name, :email, :phone, :password, :admin_id, :admin_phone, :admin_email, :admin_name)`,
          {
            type: sequelize.QueryTypes.INSERT,
            replacements: {
              full_name: pendingMember.full_name,
              email: pendingMember.email,
              phone: pendingMember.phone,
              password: storedPassword,
              admin_id: adminInfo.id || 'system',
              admin_phone: adminInfo.phone || '',
              admin_email: adminInfo.email || '',
              admin_name: adminInfo.name || 'System Admin'
            }
          }
        );
      } catch (e) {
        if (String(e.message).includes('Unknown column') || String(e.message).includes('ER_BAD_FIELD_ERROR')) {
          await sequelize.query(
            `INSERT INTO approved_members (full_name, email, phone, password)
             VALUES (:full_name, :email, :phone, :password)`,
            {
              type: sequelize.QueryTypes.INSERT,
              replacements: {
                full_name: pendingMember.full_name,
                email: pendingMember.email,
                phone: pendingMember.phone,
                password: storedPassword
              }
            }
          );
        } else {
          throw e;
        }
      }

      pendingMember.status = 'approved';
      pendingMember.approved = true;
      await pendingMember.save();

      return ok(res, { processed: 'approve', member: toMemberDTO(pendingMember) });
    }

    await sequelize.query(
      `INSERT INTO denied_access (full_name, email, phone, denied_at, restriction_reason)
       VALUES (:full_name, :email, :phone, NOW(), 'Admin denied')`,
      {
        type: sequelize.QueryTypes.INSERT,
        replacements: {
          full_name: pendingMember.full_name,
          email: pendingMember.email,
          phone: pendingMember.phone
        }
      }
    );

    pendingMember.status = 'denied';
    pendingMember.approved = false;
    await pendingMember.save();

    return ok(res, { processed: 'deny', member: toMemberDTO(pendingMember) });
  } catch (e) {
    console.error('Approval Error:', e);
    return fail(res, 500, 'System error processing approval decision');
  }
});

// GET /api/members/deleted
router.get('/deleted', async (req, res) => {
  try {
    const deletedRows = await sequelize.query(
      `SELECT id, original_member_id, full_name, email, phone, status, approved, loanAmount, savingsAmount, admin_id, admin_phone, admin_email, admin_name, deleted_at, deleted_by
       FROM deleted_members
       ORDER BY deleted_at DESC`,
      { type: sequelize.QueryTypes.SELECT }
    );
    return ok(res, deletedRows);
  } catch (e) {
    console.error('[members/deleted]', e);
    return fail(res, 500, 'System error fetching deleted members');
  }
});

// POST /api/members/delete
router.post('/delete', async (req, res) => {
  try {
    const { id, password } = req.body || {};
    if (!id || !password) return fail(res, 400, 'Missing id or admin password');

    const admins = await sequelize.query(
      `SELECT password_hash FROM admins`,
      { type: sequelize.QueryTypes.SELECT }
    );
    if (!admins || admins.length === 0) return fail(res, 403, 'No admin account found');

    let isMatch = false;
    for (const admin of admins) {
      if (admin.password_hash && await bcrypt.compare(String(password), admin.password_hash)) {
        isMatch = true;
        break;
      }
    }
    if (!isMatch) return fail(res, 401, 'Wrong admin password');

    let approvedRow = null;
    let approvedRows = await sequelize.query(
      `SELECT id, full_name, email, phone, password, loanAmount, savingsAmount
       FROM approved_members
       WHERE id = :id
       LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { id: Number(id) } }
    );

    if (!approvedRows || approvedRows.length === 0) {
      // Fallback in case the approved member is still in the members table
      approvedRows = await sequelize.query(
        `SELECT id, full_name, email, phone, password_hash AS password, loanAmount, savingsAmount
         FROM members
         WHERE id = :id AND status = 'approved'
         LIMIT 1`,
        { type: sequelize.QueryTypes.SELECT, replacements: { id: Number(id) } }
      );
    }

    if (!approvedRows || approvedRows.length === 0) {
      console.warn('[members/delete] approved member not found for id:', id);
      return fail(res, 404, 'Member not found');
    }

    approvedRow = approvedRows[0];
    const deleteParams = {
      original_member_id: approvedRow.id,
      full_name: approvedRow.full_name,
      email: approvedRow.email,
      phone: approvedRow.phone || '',
      password: approvedRow.password || null,
      status: 'approved',
      approved: 1,
      loanAmount: approvedRow.loanAmount || 0.00,
      savingsAmount: approvedRow.savingsAmount || 0.00,
      admin_id: approvedRow.admin_id || null,
      admin_phone: approvedRow.admin_phone || null,
      admin_email: approvedRow.admin_email || null,
      admin_name: approvedRow.admin_name || null,
      deleted_by: 'admin'
    };

    await sequelize.query(
      `INSERT INTO deleted_members (original_member_id, full_name, email, phone, password, status, approved, loanAmount, savingsAmount, admin_id, admin_phone, admin_email, admin_name, deleted_by)
       VALUES (:original_member_id, :full_name, :email, :phone, :password, :status, :approved, :loanAmount, :savingsAmount, :admin_id, :admin_phone, :admin_email, :admin_name, :deleted_by)`,
      { replacements: deleteParams }
    );

    await sequelize.query(
      `DELETE FROM approved_members WHERE id = :id`,
      { replacements: { id: Number(id) } }
    );

    return ok(res, { deleted: true });
  } catch (e) {
    console.error('[members/delete]', e);
    return fail(res, 500, 'System error deleting member');
  }
});

// POST /api/members/restore
router.post('/restore', async (req, res) => {
  try {
    const { id, password } = req.body || {};
    if (!id || !password) return fail(res, 400, 'Missing id or admin password');

    const admins = await sequelize.query(
      `SELECT password_hash FROM admins`,
      { type: sequelize.QueryTypes.SELECT }
    );
    if (!admins || admins.length === 0) return fail(res, 403, 'No admin account found');

    let isMatch = false;
    for (const admin of admins) {
      if (admin.password_hash && await bcrypt.compare(String(password), admin.password_hash)) {
        isMatch = true;
        break;
      }
    }
    if (!isMatch) return fail(res, 401, 'Wrong admin password');

    const deletedRows = await sequelize.query(
      `SELECT original_member_id, full_name, email, phone, password, status, approved, loanAmount, savingsAmount, admin_id, admin_phone, admin_email, admin_name
       FROM deleted_members
       WHERE id = :id
       LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { id: Number(id) } }
    );
    if (!deletedRows || deletedRows.length === 0) return fail(res, 404, 'Deleted member not found');
    const deletedRow = deletedRows[0];

    try {
      await sequelize.query(
        `INSERT INTO approved_members (full_name, email, phone, password, status, approved, loanAmount, savingsAmount, admin_id, admin_phone, admin_email, admin_name)
         VALUES (:full_name, :email, :phone, :password, :status, :approved, :loanAmount, :savingsAmount, :admin_id, :admin_phone, :admin_email, :admin_name)`,
        {
          replacements: {
            full_name: deletedRow.full_name,
            email: deletedRow.email,
            phone: deletedRow.phone || '',
            password: deletedRow.password || null,
            status: deletedRow.status || 'approved',
            approved: deletedRow.approved ? 1 : 0,
            loanAmount: deletedRow.loanAmount || 0.00,
            savingsAmount: deletedRow.savingsAmount || 0.00,
            admin_id: deletedRow.admin_id || null,
            admin_phone: deletedRow.admin_phone || null,
            admin_email: deletedRow.admin_email || null,
            admin_name: deletedRow.admin_name || null
          }
        }
      );
    } catch (e) {
      if (String(e.message).includes('Unknown column') || String(e.message).includes('ER_BAD_FIELD_ERROR')) {
        await sequelize.query(
          `INSERT INTO approved_members (full_name, email, phone, password)
           VALUES (:full_name, :email, :phone, :password)`,
          {
            replacements: {
              full_name: deletedRow.full_name,
              email: deletedRow.email,
              phone: deletedRow.phone || '',
              password: deletedRow.password || null
            }
          }
        );
      } else {
        throw e;
      }
    }

    await sequelize.query(
      `UPDATE members SET status = 'approved', approved = 1 WHERE email = :email`,
      { replacements: { email: deletedRow.email } }
    );

    await sequelize.query(
      `DELETE FROM deleted_members WHERE id = :id`,
      { replacements: { id: Number(id) } }
    );

    return ok(res, { restored: true });
  } catch (e) {
    console.error('[members/restore]', e);
    return fail(res, 500, 'System error restoring member');
  }
});

/**
 * GET /api/members/approver-contact
 * Fetch the admin's contact info who approved the member
 * Query: ?email=member@example.com
 */
router.get('/approver-contact', async (req, res) => {
  const defaultApprover = {
    admin_id: 'system',
    admin_phone: '',
    admin_email: '',
    admin_name: 'System Admin'
  };

  try {
    const { email } = req.query || {};
    let approved = [];

    if (email) {
      try {
        approved = await sequelize.query(
          `SELECT admin_id, admin_phone, admin_email, admin_name FROM approved_members WHERE email = :email LIMIT 1`,
          {
            type: sequelize.QueryTypes.SELECT,
            replacements: { email: String(email).toLowerCase().trim() }
          }
        );
      } catch (innerErr) {
        if (
          String(innerErr.message).includes('Unknown column') ||
          String(innerErr.message).includes('ER_BAD_FIELD_ERROR')
        ) {
          console.warn('Approver contact schema mismatch, falling back to default admin:', innerErr.message);
          return ok(res, defaultApprover);
        }
        throw innerErr;
      }
    }

    if (approved && approved.length > 0 && (approved[0].admin_phone || approved[0].admin_email || approved[0].admin_name)) {
      return ok(res, approved[0]);
    }

    // If no approver information exists for this member, fall back to the registered admins database.
    const admins = await sequelize.query(
      `SELECT id, full_name, email, phone FROM admins WHERE (phone <> '' OR email <> '') ORDER BY id ASC LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT }
    );

    if (admins && admins.length > 0) {
      const admin = admins[0];
      return ok(res, {
        admin_id: admin.id,
        admin_name: admin.full_name || 'System Admin',
        admin_email: admin.email || '',
        admin_phone: admin.phone || ''
      });
    }

    return ok(res, defaultApprover);
  } catch (e) {
    console.error('Approver Contact Error:', e);
    return fail(res, 500, 'System error fetching approver contact');
  }
});

// POST /api/members/reject (legacy endpoint; keeps old workflow intact)
router.post('/reject', async (req, res) => {
  try {
    const { id } = req.body || {};
    if (!id) return fail(res, 400, 'Missing id');

    const member = await Member.findByPk(Number(id));
    if (!member) return fail(res, 404, 'Member not found');

    member.status = 'denied';
    member.approved = false;
    await member.save();

    return ok(res, toMemberDTO(member));
  } catch (e) {
    return fail(res, 500, 'System error rejecting member');
  }
});

// POST /api/members/forgot-password
// { email }
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return fail(res, 400, 'Missing email address');

    const cleanEmail = String(email).toLowerCase().trim();

    // Check if user exists in either table
    const approvedRows = await sequelize.query(
      `SELECT id FROM approved_members WHERE email = :email LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { email: cleanEmail } }
    );
    const pendingMember = await Member.findOne({ where: { email: cleanEmail } });

    if (!pendingMember && (!approvedRows || approvedRows.length === 0)) {
      // Return 200 anyway to prevent email enumeration attacks
      return ok(res, { success: true, message: 'If the email exists, a reset link was generated.' });
    }

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex');

    // Insert into password_reset_temp (expires in 30 mins)
    await sequelize.query(
      `INSERT INTO password_reset_temp (email, token, expiry) 
       VALUES (:email, :token, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
      { type: sequelize.QueryTypes.INSERT, replacements: { email: cleanEmail, token } }
    );

    // Return the reset link so the frontend can display it (since we are simulating email delivery)
    const resetLink = `http://localhost:3000/member.html?reset_token=${token}`;
    return ok(res, { success: true, message: 'Reset link generated successfully', resetLink });
  } catch (e) {
    return fail(res, 500, 'System error processing forgot password request');
  }
});

// POST /api/members/recover-password
// { token, new_password }
router.post('/recover-password', async (req, res) => {
  try {
    const { token, new_password } = req.body || {};
    if (!token || !new_password) return fail(res, 400, 'Missing token or new password');

    // Find valid token
    const tokenRows = await sequelize.query(
      `SELECT email FROM password_reset_temp WHERE token = :token AND expiry > NOW() LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { token: String(token) } }
    );

    if (!tokenRows || tokenRows.length === 0) {
      return fail(res, 400, 'Invalid or expired password reset token');
    }

    const email = tokenRows[0].email;

    // Look up member
    let foundMember = null;
    let isApprovedTable = false;

    const approvedRows = await sequelize.query(
      `SELECT id FROM approved_members WHERE email = :email LIMIT 1`,
      { type: sequelize.QueryTypes.SELECT, replacements: { email } }
    );

    if (approvedRows && approvedRows.length > 0) {
      foundMember = approvedRows[0];
      isApprovedTable = true;
    } else {
      foundMember = await Member.findOne({ where: { email } });
    }

    if (!foundMember) return fail(res, 404, 'Account associated with this token no longer exists');

    const password_hash = await bcrypt.hash(String(new_password), 10);
    
    if (isApprovedTable) {
      await sequelize.query(
        `UPDATE approved_members SET password = :hash WHERE id = :id`,
        { type: sequelize.QueryTypes.UPDATE, replacements: { hash: password_hash, id: foundMember.id } }
      );
    } else {
      foundMember.password_hash = password_hash;
      await foundMember.save();
    }

    // Delete token so it can't be reused
    await sequelize.query(
      `DELETE FROM password_reset_temp WHERE email = :email`,
      { type: sequelize.QueryTypes.DELETE, replacements: { email } }
    );

    return ok(res, { success: true, message: 'Password updated successfully' });
  } catch (e) {
    return fail(res, 500, 'System error recovering password');
  }
});

module.exports = router;

