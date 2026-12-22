import { useEffect, useState } from 'react'
import { Download, Share, X, WifiOff, Wifi, AlertTriangle } from 'lucide-react'
import { Button } from './ui/Button'

const KEY = 'kashere-install-dismissed'
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream
const isSlowConnection = () => {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  return conn ? ['slow-2g', '2g'].includes(conn.effectiveType) : false
}

/** Top-positioned offline/reconnection/slow-network banners + one-time install prompt. */
export function InstallPrompt() {
  const [evt, setEvt] = useState(null)
  const [show, setShow] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [reconnected, setReconnected] = useState(false)
  const [slow, setSlow] = useState(isSlowConnection)
  const [slowDismissed, setSlowDismissed] = useState(false)

  useEffect(() => {
    let t
    const on = () => {
      setOnline(true)
      setReconnected(true)
      clearTimeout(t)
      t = setTimeout(() => setReconnected(false), 3500)
    }
    const off = () => {
      setOnline(false)
      setReconnected(false)
    }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
    const onConn = () => setSlow(isSlowConnection())
    conn?.addEventListener?.('change', onConn)

    return () => {
      clearTimeout(t)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      conn?.removeEventListener?.('change', onConn)
    }
  }, [])

  useEffect(() => {
    if (standalone() || localStorage.getItem(KEY)) return undefined
    const onPrompt = (e) => { e.preventDefault(); setEvt(e); setShow(true) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    let t
    if (isIos()) t = setTimeout(() => setShow(true), 4000)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); clearTimeout(t) }
  }, [])

  const dismiss = () => { localStorage.setItem(KEY, '1'); setShow(false) }
  const install = async () => { if (!evt) return; evt.prompt(); await evt.userChoice.catch(() => {}); dismiss() }

  return (
    <>
      {!online && (
        <div className="offline-bar" role="status" aria-live="assertive">
          <WifiOff size={15} />
          <span>You&apos;re offline. Some features won&apos;t load until you reconnect.</span>
        </div>
      )}
      {online && reconnected && (
        <div className="offline-bar offline-bar--ok" role="status" aria-live="polite">
          <Wifi size={15} />
          <span>Back online — connection restored.</span>
        </div>
      )}
      {online && !reconnected && slow && !slowDismissed && (
        <div className="offline-bar offline-bar--slow" role="status" aria-live="polite">
          <AlertTriangle size={15} />
          <span>Slow connection detected. Pages may take longer to load.</span>
          <button type="button" className="offline-bar__x" onClick={() => setSlowDismissed(true)} aria-label="Dismiss slow network notice">
            <X size={14} />
          </button>
        </div>
      )}
      {show && (
        <div className="install" role="dialog" aria-label="Install Kashmart">
          <div className="install__icon"><Download size={20} /></div>
          <div className="grow">
            <b>Install Kashmart</b>
            <p>{evt ? 'Add it to your home screen for one-tap access.' : <>Tap <Share size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> then &ldquo;Add to Home Screen&rdquo;.</>}</p>
          </div>
          {evt && <Button size="sm" onClick={install}>Install</Button>}
          <button className="iconbtn" onClick={dismiss} aria-label="Dismiss" style={{ width: 34, height: 34 }}><X size={16} /></button>
        </div>
      )}
    </>
  )
}
