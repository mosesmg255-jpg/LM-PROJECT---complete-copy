const express = require('express');
const bcrypt = require('bcryptjs');
const { Loan, Member, sequelize } = require('../models');

const router = express.Router();

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

function loanDTO(l) {
  return {
    id: String(l.id),
    borrower_id: String(l.borrower_id),
    borrower_name: l.borrower_name,
    amount: Number(l.amount),
    duration: l.duration,
    interest_rate: Number(l.interest_rate),
    status: l.status,
    timestamp: l.created_at
  };
}

// POST /api/loans/create
router.post('/create', async (req, res) => {
  try {
    const { member_id, amount, duration, interest_rate, borrower_name, pin, admin_override } = req.body || {};
    if (!member_id || !amount) return fail(res, 400, 'Missing loan fields');

    let borrowerNameClean = borrower_name;
    let pinValid = false;

    // Admin/Treasurer direct assignment - skip PIN verification
    if (admin_override) {
      pinValid = true;
    }

    // Check members table first
    const member = await Member.findByPk(member_id);
    if (member) {
      if (!pinValid && pin && member.transaction_pin) {
        pinValid = await bcrypt.compare(String(pin), member.transaction_pin);
      }
      if (!borrowerNameClean) borrowerNameClean = member.full_name;
    }

    // Fallback to approved_members
    if (!pinValid && pin) {
      const [approved] = await sequelize.query(
        `SELECT full_name, password FROM approved_members WHERE id = :id LIMIT 1`,
        { replacements: { id: member_id } }
      );
      if (approved.length) {
        if (!borrowerNameClean) borrowerNameClean = approved[0].full_name;
        if (approved[0].password) {
          pinValid = await bcrypt.compare(String(pin), approved[0].password);
        }
      }
    }

    // If no admin_override and no valid pin, also try to resolve borrower name
    if (!pinValid && !admin_override) {
      if (!borrowerNameClean) {
        const [approved] = await sequelize.query(
          `SELECT full_name FROM approved_members WHERE id = :id LIMIT 1`,
          { replacements: { id: member_id } }
        );
        if (approved.length) borrowerNameClean = approved[0].full_name;
      }
      return fail(res, 403, 'Missing or incorrect security PIN');
    }

    const loan = await Loan.create({
      borrower_id: Number(member_id),
      borrower_name: String(borrowerNameClean || 'Member'),
      amount: Number(amount),
      duration: duration ? Number(duration) : 0,
      interest_rate: interest_rate ? Number(interest_rate) : 0,
      status: 'Active'
    });

    return ok(res, loanDTO(loan));
  } catch (e) {
    console.error('[loans/create]', e);
    return fail(res, 500, 'System error creating loan');
  }
});

// GET /api/loans/all
router.get('/all', async (req, res) => {
  try {
    const loans = await Loan.findAll({ order: [['created_at', 'DESC']] });
    return ok(res, loans.map(loanDTO));
  } catch (e) {
    console.error('[loans/all]', e);
    return fail(res, 500, 'System error fetching loans');
  }
});

// GET /api/loans/stats
// Returns tile counts for Control Sector dashboard
router.get('/stats', async (req, res) => {
  try {
    const [rows] = await sequelize.query(`
      SELECT
        COUNT(*)                                             AS total,
        SUM(status = 'Active')                              AS loan_applications,
        SUM(status = 'Approved')                            AS approved_loans,
        SUM(status = 'Disbursed')                           AS disbursed_loans,
        SUM(status = 'Overdue')                             AS overdue_loans,
        SUM(status = 'Settled')                             AS settled_loans,
        COUNT(DISTINCT borrower_id)                         AS borrowers,
        (SELECT COUNT(*) FROM repayments)                   AS repayment_records,
        (SELECT COUNT(*) FROM admins)                       AS users,
        (SELECT COUNT(*) FROM approved_members)             AS approved_members_count
      FROM loans
    `);
    const s = rows[0] || {};
    return ok(res, {
      loan_applications:  Number(s.loan_applications  || 0),
      approved_loans:     Number(s.approved_loans     || 0),
      disbursed_loans:    Number(s.disbursed_loans    || 0),
      repayment_records:  Number(s.repayment_records  || 0),
      overdue_loans:      Number(s.overdue_loans      || 0),
      borrowers:          Number(s.approved_members_count || 0),
      loan_products:      Number(s.total              || 0),
      users:              Number(s.users              || 0),
      settled_loans:      Number(s.settled_loans      || 0)
    });
  } catch (e) {
    console.error('[loans/stats]', e);
    return fail(res, 500, 'System error fetching loan stats');
  }
});

// POST /api/loans/settle  { id }
router.post('/settle', async (req, res) => {
  try {
    const { id } = req.body || {};
    if (!id) return fail(res, 400, 'Missing id');
    const loan = await Loan.findByPk(Number(id));
    if (!loan) return fail(res, 404, 'Loan not found');
    loan.amount = 0;
    loan.status = 'Settled';
    await loan.save();
    return ok(res, loanDTO(loan));
  } catch (e) {
    console.error('[loans/settle]', e);
    return fail(res, 500, 'System error settling loan');
  }
});

// DELETE /api/loans/drop  { id }
router.delete('/drop', async (req, res) => {
  try {
    const { id } = req.body || {};
    if (!id) return fail(res, 400, 'Missing id');
    const deleted = await Loan.destroy({ where: { id: Number(id) } });
    if (!deleted) return fail(res, 404, 'Loan not found');
    return ok(res, { deleted: true });
  } catch (e) {
    console.error('[loans/drop]', e);
    return fail(res, 500, 'System error dropping loan');
  }
});

// DELETE /api/loans/drop-many  { ids: [] }
router.delete('/drop-many', async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!ids || !Array.isArray(ids) || ids.length === 0) return fail(res, 400, 'Missing ids array');
    const { Op } = require('sequelize');
    await Loan.destroy({ where: { id: { [Op.in]: ids.map(Number) } } });
    return ok(res, { deleted: true, count: ids.length });
  } catch (e) {
    console.error('[loans/drop-many]', e);
    return fail(res, 500, 'System error dropping loans');
  }
});

module.exports = router;
