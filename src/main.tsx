import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import SuperAdmin from './SuperAdmin'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname.replace(/\/+$/, '') === '/superadmin' ? <SuperAdmin /> : <App /> }
  </React.StrictMode>,
)