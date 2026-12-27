import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import SuperAdmin from './SuperAdmin'
import RecoverPassword from './RecoverPassword'
import ReturnOptOut from './ReturnOptOut'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname.replace(/\/+$/, '') === '/retorno' ? <ReturnOptOut /> : window.location.pathname.replace(/\/+$/, '') === '/superadmin' ? <SuperAdmin /> : window.location.pathname.replace(/\/+$/, '') === '/recuperar-senha' ? <RecoverPassword /> : <App /> }
  </React.StrictMode>,
)