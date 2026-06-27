const express = require('express');
const multer = require('multer');
const path = require('path');
const { ExpenseClaim, Member } = require('../models');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, '../uploads/')),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

router.post('/create', upload.single('receipt'), async (req, res) => {
  try {
    const { member_id, category, amount } = req.body;
    if (!member_id || !category || !amount) {
      return fail(res, 400, 'Missing expense claim fields');
    }

    if (!req.file) {
      return fail(res, 400, 'Receipt file is mandatory for expense claims');
    }

    const member = await Member.findByPk(Number(member_id));
    if (!member) return fail(res, 404, 'Member not found');

    const receipt_url = `/uploads/${req.file.filename}`;

    const claim = await ExpenseClaim.create({
      member_id: Number(member_id),
      category,
      amount: Number(amount),
      receipt_url
    });

    return ok(res, claim);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

router.get('/all', async (req, res) => {
  try {
    const claims = await ExpenseClaim.findAll({ order: [['created_at', 'DESC']] });
    // Also include member info if needed, but we don't have associations set up in index.js yet
    return ok(res, claims);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

router.post('/authorize', async (req, res) => {
  try {
    const { id, action } = req.body;
    if (!id || !['approve', 'reject'].includes(action)) {
      return fail(res, 400, 'Invalid request parameters');
    }

    const claim = await ExpenseClaim.findByPk(id);
    if (!claim) return fail(res, 404, 'Expense claim not found');

    claim.status = action === 'approve' ? 'Authorized' : 'Rejected';
    await claim.save();

    return ok(res, claim);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

module.exports = router;
