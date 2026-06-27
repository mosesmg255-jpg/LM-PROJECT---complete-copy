const express = require('express');
const multer = require('multer');
const path = require('path');
const { Contribution, Member } = require('../models');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, '../uploads/')),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

function ok(res, data) { return res.json({ status: 'success', message: 'OK', data }); }
function fail(res, code, message) { return res.status(code).json({ status: 'fail', message }); }

router.post('/create', upload.single('receipt'), async (req, res) => {
  try {
    const { member_id, amount, payment_method } = req.body;
    if (!member_id || !amount || !payment_method) {
      return fail(res, 400, 'Missing contribution fields');
    }

    const member = await Member.findByPk(Number(member_id));
    if (!member) return fail(res, 404, 'Member not found');

    const receipt_url = req.file ? `/uploads/${req.file.filename}` : null;

    const contribution = await Contribution.create({
      member_id: Number(member_id),
      member_name: member.full_name || member.name,
      amount: Number(amount),
      payment_method,
      receipt_url
    });

    return ok(res, contribution);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

router.get('/all', async (req, res) => {
  try {
    const contributions = await Contribution.findAll({ order: [['created_at', 'DESC']] });
    return ok(res, contributions);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

router.post('/reconcile', async (req, res) => {
  try {
    const { id, action } = req.body;
    if (!id || !['approve', 'reject'].includes(action)) {
      return fail(res, 400, 'Invalid request parameters');
    }

    const contribution = await Contribution.findByPk(id);
    if (!contribution) return fail(res, 404, 'Contribution not found');

    contribution.status = action === 'approve' ? 'Reconciled' : 'Rejected';
    await contribution.save();

    return ok(res, contribution);
  } catch (err) {
    return fail(res, 500, err.message);
  }
});

module.exports = router;
