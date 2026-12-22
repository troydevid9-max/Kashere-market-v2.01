import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bell, Eye, EyeOff, Copy, PlusCircle, Landmark, Building2, History,
  Lock, Clock, ChevronRight, ShoppingBag, Plus, ArrowDownLeft, Sun, Moon
} from 'lucide-react'
import { Modal } from '../components/ui/Modal'
import { Field } from '../components/ui/Field'
import { Button } from '../components/ui/Button'
import { useUser } from '../context/UserContext'
import { useLive } from '../context/LiveContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../components/ui/Toast'
import { Async } from '../components/ui/State'
import { useApi } from '../hooks/useApi'
import { api } from '../api'
import { completePayment } from '../lib/pay'
import { naira, initials } from '../lib/format'
import './Wallet.css'

const money = (n) => '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtTxnDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const hello = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const TXN_META = {
  topup: { title: 'Added Money', category: 'Deposit', status: 'Successful', tone: 'ok', Icon: Plus },
  sale: { title: 'Sale Payout', category: 'Escrow', status: 'Completed', tone: 'ok', Icon: ShoppingBag },
  refund: { title: 'Order Refund', category: 'Escrow', status: 'Successful', tone: 'ok', Icon: ArrowDownLeft },
  withdrawal: { title: 'Withdrawal', category: 'Withdrawal', status: 'Completed', tone: 'muted', Icon: Landmark },
  withdrawal_refund: { title: 'Withdrawal Returned', category: 'Refund', status: 'Successful', tone: 'ok', Icon: ArrowDownLeft },
  transfer_in: { title: 'Money Received', category: 'Transfer', status: 'Successful', tone: 'ok', Icon: ArrowDownLeft },
  transfer_out: { title: 'Money Sent', category: 'Transfer', status: 'Completed', tone: 'muted', Icon: ShoppingBag }
}

/** Small white shopping-bag K mark matching the wallet card mockup. */
function BagK() {
  return (
    <svg className="wl__bagk" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M9.5 9V7a4.5 4.5 0 0 1 9 0v2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="4" y="8.5" width="20" height="16.5" rx="4" fill="currentColor" />
      <path d="M11 12.8v8.4M17.2 12.8l-4.2 4.2 4.4 4.2" fill="none" stroke="#0B0B0B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Subtle glossy curved arc overlay for the obsidian wallet card. */
function CardArc() {
  return (
    <svg className="wl__arc" viewBox="0 0 400 230" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wlArcFill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.14" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="wlArcStroke" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
          <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M210 -20 C 310 35, 360 120, 315 260 L 420 260 L 420 -20 Z" fill="url(#wlArcFill)" />
      <path d="M210 -20 C 310 35, 360 120, 315 260" fill="none" stroke="url(#wlArcStroke)" strokeWidth="1.4" />
      <path d="M265 245 C 315 170, 350 115, 420 90" fill="none" stroke="url(#wlArcStroke)" strokeWidth="1" opacity="0.6" />
    </svg>
  )
}

export function WalletPage() {
  const { currentUser } = useUser()
  const q = useApi(currentUser ? '/api/wallet' : null, { interval: 20000 })
  if (!currentUser) {
    return (
      <div className="container">
        <div className="empty">
          <Lock size={36} />
          <h3>Log in to open your wallet</h3>
          <Link to="/login" className="btn btn--primary">Log in</Link>
        </div>
      </div>
    )
  }
  return <Async q={q}>{(d) => <Wallet data={d} reload={q.reload} />}</Async>
}

function Wallet({ data, reload }) {
  const { currentUser, refresh } = useUser()
  const { unreadNotifications } = useLive()
  const { isDark, toggleTheme } = useTheme()
  const { show } = useToast()
  const navigate = useNavigate()
  const txRef = useRef(null)

  const [hidden, setHidden] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [mode, setMode] = useState(null) // 'add' | 'withdraw' | 'bank'
  const [form, setForm] = useState({ amount: '', bankName: '', accountNumber: '', accountName: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError('') }
  const close = () => {
    setMode(null)
    setForm({ amount: '', bankName: '', accountNumber: '', accountName: '' })
    setError('')
  }
  const openModal = (next) => () => {
    setError('')
    setForm({
      amount: '',
      bankName: data.linkedBank?.bankName || '',
      accountNumber: '',
      accountName: data.linkedBank?.accountName || ''
    })
    setMode(next)
  }

  const jumpHistory = () => {
    setShowAll(true)
    setTimeout(() => txRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40)
  }

  const copyAccount = async () => {
    if (!data.linkedBank) {
      show('Link a bank account first.', 'error')
      return
    }
    const masked = `**** **** **** ${data.linkedBank.accountNumberLast4}`
    try {
      await navigator.clipboard.writeText(masked)
      show('Masked account number copied.')
    } catch {
      show('Copy failed. Please copy manually.', 'error')
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (mode === 'bank') {
      if (form.bankName.trim().length < 2) return setError('Enter your bank name.')
      if (!/^\d{10}$/.test(form.accountNumber.trim())) return setError('Account number must be 10 digits.')
      if (form.accountName.trim().length < 3) return setError('Enter the account name.')
      setBusy(true)
      try {
        await api.put('/api/wallet/bank', {
          bankName: form.bankName.trim(),
          accountNumber: form.accountNumber.trim(),
          accountName: form.accountName.trim()
        })
        show('Bank account saved.')
        close()
        await reload()
      } catch (err) {
        setError(err.message)
      } finally {
        setBusy(false)
      }
      return
    }

    const n = Number(form.amount)
    if (!Number.isInteger(n) || n < 100) return setError('Enter a whole-naira amount of ₦100 or more.')
    if (mode === 'withdraw') {
      if (n < 1000) return setError('Minimum withdrawal is ₦1,000.')
      if (form.bankName.trim().length < 2) return setError('Enter your bank name.')
      if (!/^\d{10}$/.test(form.accountNumber.trim())) return setError('Account number must be 10 digits.')
      if (form.accountName.trim().length < 3) return setError('Enter the account name.')
    }
    setBusy(true)
    try {
      if (mode === 'add') {
        const r = await completePayment(await api.post('/api/wallet/topup', { amount: n }))
        if (r === 'settled') show(`${naira(n)} added to your wallet.`)
      } else {
        await api.post('/api/wallet/withdraw', {
          amount: n,
          bankName: form.bankName.trim(),
          accountNumber: form.accountNumber.trim(),
          accountName: form.accountName.trim()
        })
        show('Withdrawal requested. We pay out within 24 hours.')
      }
      close()
      await reload()
      refresh()
    } catch (err) {
      if (err.code === 'NOT_VERIFIED') {
        show('Verify your student ID to use your wallet.', 'error')
        navigate('/verify')
      } else {
        setError(err.message)
      }
    } finally {
      setBusy(false)
    }
  }

  const list = showAll ? data.transactions : data.transactions.slice(0, 5)
  const linked = data.linkedBank
  const titles = { add: 'Add Money', withdraw: 'Withdraw to Bank', bank: linked ? 'Update Bank Account' : 'Link Bank Account' }

  return (
    <div className="wl">
      <div className="wl__in">
        {/* Top bar */}
        <header className="wl__top">
          <div className="wl__who">
            <Link to="/profile" className="wl__avatar" aria-label="Your profile">{initials(currentUser.name)}</Link>
            <div className="wl__greet">
              <span>{hello()}</span>
              <strong>{currentUser.name}</strong>
            </div>
          </div>
          <div className="wl__tools">
            <button type="button" className="wl__iconbtn" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <Link to="/notifications" className="wl__iconbtn" aria-label={`Notifications, ${unreadNotifications} unread`}>
              <Bell size={21} />
              {unreadNotifications > 0 && <span className="iconbtn__n">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>}
            </Link>
          </div>
        </header>

        <section className="wl__section" aria-label="My Wallet">
          <h1 className="wl__title">My Wallet</h1>

          {/* Obsidian curved card */}
          <div className="wl__card">
            <CardArc />
            <div className="wl__card-top">
              <span className="wl__brand"><BagK /><span>KASHMART</span></span>
              <span className="wl__bank">{linked ? linked.bankName : 'No bank linked'}</span>
            </div>

            <div className="wl__card-bal">
              <span className="wl__card-lbl">Available Balance</span>
              <div className="wl__card-amt-row">
                <strong>{hidden ? '••••••' : money(data.balance)}</strong>
                <button
                  type="button"
                  className="wl__eye"
                  onClick={() => setHidden((h) => !h)}
                  aria-label={hidden ? 'Show balance' : 'Hide balance'}
                >
                  {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <div className="wl__card-foot">
              <span className="wl__card-lbl">Account Number</span>
              <div className="wl__acct-row">
                <span className="wl__acct">
                  {linked ? `**** **** **** ${linked.accountNumberLast4}` : 'Not linked yet'}
                </span>
                <button type="button" className="wl__copy" onClick={copyAccount} aria-label="Copy account number">
                  <Copy size={17} />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quick actions (no P2P Send/Receive for launch) */}
        <div className="wl__acts" role="group" aria-label="Wallet actions">
          <button type="button" className="wl__act" onClick={openModal('add')}>
            <span className="wl__act-ico"><PlusCircle size={22} /></span>
            <span>Add Money</span>
          </button>
          <button type="button" className="wl__act" onClick={openModal('withdraw')}>
            <span className="wl__act-ico"><Landmark size={21} /></span>
            <span>Withdraw</span>
          </button>
          <button type="button" className="wl__act" onClick={openModal('bank')}>
            <span className="wl__act-ico"><Building2 size={21} /></span>
            <span>Bank</span>
          </button>
          <button type="button" className="wl__act" onClick={jumpHistory}>
            <span className="wl__act-ico"><History size={21} /></span>
            <span>History</span>
          </button>
        </div>

        {/* Dual balance summary card */}
        <section className="wl__dual" aria-label="Escrow and pending balances">
          <Link to="/orders" className="wl__dual-item">
            <span className="wl__dual-ico"><Lock size={16} /></span>
            <div className="wl__dual-body">
              <small>Escrow Balance</small>
              <strong>{hidden ? '••••' : money(data.escrowBalance || 0)}</strong>
            </div>
            <ChevronRight size={17} className="wl__chev" />
          </Link>
          <div className="wl__dual-div" aria-hidden="true" />
          <Link to="/orders?role=seller" className="wl__dual-item">
            <span className="wl__dual-ico"><Clock size={16} /></span>
            <div className="wl__dual-body">
              <small>Pending Balance</small>
              <strong>{hidden ? '••••' : money(data.pendingEscrow || 0)}</strong>
            </div>
            <ChevronRight size={17} className="wl__chev" />
          </Link>
        </section>

        {/* Recent Transactions */}
        <section className="wl__txns" ref={txRef}>
          <div className="wl__head">
            <h2>Recent Transactions</h2>
            {data.transactions.length > 5 && (
              <button type="button" onClick={() => setShowAll((a) => !a)}>
                {showAll ? 'Show Less' : 'View All'} <ChevronRight size={16} />
              </button>
            )}
          </div>

          <div className="wl__list">
            {list.length === 0 && (
              <div className="empty card wl__empty">
                <p>No transactions yet. Top-ups and payouts will appear here.</p>
              </div>
            )}
            {list.map((t) => {
              const meta = TXN_META[t.type] || { title: t.description || t.type, category: 'Wallet', status: t.amount > 0 ? 'Successful' : 'Completed', tone: t.amount > 0 ? 'ok' : 'muted', Icon: ShoppingBag }
              const Icon = meta.Icon
              const title = t.description || meta.title
              const positive = t.amount > 0
              return (
                <div key={t.id} className="txn">
                  <span className="txn__ico"><Icon size={19} /></span>
                  <div className="txn__main">
                    <b>{title}</b>
                    <small>{meta.category} • {fmtTxnDate(t.createdAt)}</small>
                  </div>
                  <div className="txn__amt">
                    <b className={positive ? 'in' : 'out'}>{positive ? '+' : '-'}{money(Math.abs(t.amount))}</b>
                    <small className={`txn__st txn__st--${meta.tone}`}>{meta.status}</small>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <Modal open={!!mode} onClose={close} title={titles[mode] || ''}>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }} noValidate>
          {(mode === 'bank' || mode === 'withdraw') && (
            <>
              <Field label="Bank name" placeholder="e.g. GTBank" value={form.bankName} onChange={set('bankName')} />
              <Field label="Account number" inputMode="numeric" maxLength={10} placeholder="10 digits" value={form.accountNumber} onChange={set('accountNumber')} />
              <Field label="Account name" placeholder="Full name on account" value={form.accountName} onChange={set('accountName')} />
            </>
          )}
          {(mode === 'add' || mode === 'withdraw') && (
            <Field label="Amount (₦)" inputMode="numeric" type="number" min="100" placeholder="e.g. 5000" value={form.amount} onChange={set('amount')} error={error} autoFocus={mode === 'add'} />
          )}
          {mode === 'bank' && error && <p className="field__msg">{error}</p>}
          {mode === 'add' && (
            <div className="chipsrow">
              {[2000, 5000, 10000, 20000].map((n) => (
                <button type="button" key={n} className="chip" onClick={() => setForm((f) => ({ ...f, amount: String(n) }))}>{naira(n)}</button>
              ))}
            </div>
          )}
          {mode === 'withdraw' && (
            <p className="muted" style={{ fontSize: 12.5 }}>
              Minimum ₦1,000. Funds leave your wallet immediately and are paid to your bank within 24 hours. Rejected payouts return to your wallet.
            </p>
          )}
          <Button type="submit" size="lg" block loading={busy}>
            {mode === 'add' ? 'Add money' : mode === 'bank' ? 'Save bank account' : 'Request withdrawal'}
          </Button>
        </form>
      </Modal>
    </div>
  )
}
