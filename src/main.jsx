import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ThemeProvider, applyTheme } from './context/ThemeContext'
import { UserProvider } from './context/UserContext'
import { CartProvider } from './context/CartContext'
import { LiveProvider } from './context/LiveContext'
import { ToastProvider } from './components/ui/Toast'
import '@fontsource/plus-jakarta-sans/400.css'
import '@fontsource/plus-jakarta-sans/500.css'
import '@fontsource/plus-jakarta-sans/600.css'
import '@fontsource/plus-jakarta-sans/700.css'
import '@fontsource/plus-jakarta-sans/800.css'
import './index.css'
import App from './App.jsx'

// Apply saved theme synchronously before first render to prevent light/dark flash.
try { applyTheme(localStorage.getItem('kashmart-theme') || 'light') } catch { applyTheme('light') }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <UserProvider>
          <LiveProvider>
            <CartProvider>
              <ToastProvider>
                <App />
              </ToastProvider>
            </CartProvider>
          </LiveProvider>
        </UserProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
)
