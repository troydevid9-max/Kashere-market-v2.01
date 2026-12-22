import { Router } from 'express'
import crypto from 'node:crypto'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { config } from '../config.js'
import { asyncH, validate, z, now } from '../lib/http.js'
import { requireAuth, requireVerified } from '../lib/auth.js'
import * as ledger from '../lib/ledger.js'
import { startPayment } from '../lib/paymentsInit.js'

const money = z.coerce.number().int().min(100).max(1_000_000)
const bankSchema = z.object({
  bankName: z.string().trim().min(2).max(60),
  accountNumber: z.string().regex(/^\d{10}$/, 'must be 10 digits'),
  accountName: z.string().trim().min(3).max(80)
})
const actionLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip), message: { error: 'Slow down. Too many wallet actions.' } })

export default function walletRoutes(db) {
  const r = Router()
  r.use(requireAuth)

  r.get('/', asyncH(async (req, res) => {
    const u = await db('users').where({ id: req.user.id }).first('wallet_balance', 'bank_name', 'bank_account_number', 'bank_account_name')
    const rows = await db('ledger').where({ user_id: req.user.id }).orderBy('id', 'desc').limit(60)
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
    const net = rows.filter((x) => x.created_at >= monthStart.toISOString()).reduce((s, x) => s + x.amount, 0)
    const base = u.wallet_balance - net

    // Seller pending payout on active orders (escrow waiting for buyer confirmation).
    const sellerHeld = await db('orders').where({ seller_id: req.user.id }).whereIn('status', ['paid', 'shipped', 'delivered', 'disputed']).select('subtotal', 'delivery_fee')
    const pendingEscrow = sellerHeld.reduce((s, o) => s + o.subtotal - Math.round((o.subtotal * config.commissionPercent) / 100) + o.delivery_fee, 0)

    // Buyer funds currently held in escrow on active orders.
    const buyerHeld = await db('orders').where({ buyer_id: req.user.id }).whereIn('status', ['paid', 'shipped', 'delivered', 'disputed']).sum({ s: 'total' }).first()
    const escrowBalance = Number(buyerHeld?.s || 0)

    // Mask linked bank account number (fall back to most recent withdrawal bank if none saved explicitly).
    let linkedBank = null
    if (u.bank_name && u.bank_account_number) {
      linkedBank = { bankName: u.bank_name, accountNumberLast4: u.bank_account_number.slice(-4), accountName: u.bank_account_name || '' }
    } else {
      const lastW = await db('withdrawals').where({ user_id: req.user.id }).orderBy('created_at', 'desc').first('bank_name', 'account_number', 'account_name')
      if (lastW) linkedBank = { bankName: lastW.bank_name, accountNumberLast4: lastW.account_number.slice(-4), accountName: lastW.account_name || '' }
    }

    res.json({
      balance: u.wallet_balance,
      escrowBalance,
      pendingEscrow,
      linkedBank,
      monthNet: net,
      monthPercent: base > 0 ? Math.round((net / base) * 1000) / 10 : null,
      transactions: rows.map((x) => ({ id: x.id, type: x.type, amount: x.amount, balanceAfter: x.balance_after, description: x.description, createdAt: x.created_at }))
    })
  }))

  r.put('/bank', actionLimiter, validate(bankSchema), asyncH(async (req, res) => {
    const d = req.valid
    await db('users').where({ id: req.user.id }).update({
      bank_name: d.bankName,
      bank_account_number: d.accountNumber,
      bank_account_name: d.accountName
    })
    res.json({ linkedBank: { bankName: d.bankName, accountNumberLast4: d.accountNumber.slice(-4), accountName: d.accountName } })
  }))

  r.post('/topup', requireVerified, validate(z.object({ amount: money })), asyncH(async (req, res) => {
    const reference = 'KSP-' + crypto.randomBytes(8).toString('hex')
    await db('payments').insert({ id: crypto.randomUUID(), reference, kind: 'topup', user_id: req.user.id, amount: req.valid.amount, status: 'pending', provider: config.mockPayments ? 'mock' : 'paystack', meta: '{}', created_at: now() })
    res.status(201).json(await startPayment(req.user, { reference, amount: req.valid.amount }))
  }))

  r.post('/withdraw', requireVerified, actionLimiter, validate(z.object({
    amount: z.coerce.number().int().min(config.minWithdrawal).max(1_000_000),
    bankName: bankSchema.shape.bankName,
    accountNumber: bankSchema.shape.accountNumber,
    accountName: bankSchema.shape.accountName
  })), asyncH(async (req, res) => {
    const d = req.valid, id = crypto.randomUUID()
    const bal = await db.transaction(async (trx) => {
      const b = await ledger.post(trx, { userId: req.user.id, type: 'withdrawal', amount: -d.amount, refType: 'withdrawal', refId: id, description: `Withdrawal to ${d.bankName} ${d.accountNumber.slice(-4).padStart(10, '*')}` })
      await trx('withdrawals').insert({ id, user_id: req.user.id, amount: d.amount, bank_name: d.bankName, account_number: d.accountNumber, account_name: d.accountName, status: 'pending', created_at: now() })
      await trx('users').where({ id: req.user.id }).update({ bank_name: d.bankName, bank_account_number: d.accountNumber, bank_account_name: d.accountName })
      return b
    })
    res.status(201).json({ balance: bal, withdrawalId: id })
  }))

  r.get('/withdrawals', asyncH(async (req, res) => {
    const rows = await db('withdrawals').where({ user_id: req.user.id }).orderBy('created_at', 'desc').limit(30)
    res.json({ items: rows.map((w) => ({ id: w.id, amount: w.amount, bankName: w.bank_name, accountNumber: '******' + w.account_number.slice(-4), status: w.status, note: w.note, createdAt: w.created_at })) })
  }))
  return r
}
