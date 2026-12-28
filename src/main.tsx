import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ReturnOptOut from './ReturnOptOut'
import SuperAdmin from './SuperAdmin'
import RecoverPassword from './RecoverPassword'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname.replace(/\/+$/, '') === '/superadmin' ? <SuperAdmin /> : window.location.pathname.replace(/\/+$/, '') === '/recuperar-senha' ? <RecoverPassword /> : window.location.pathname.replace(/\/+$/, '') === '/cancelar-lembretes' ? <ReturnOptOut/> : <App /> }
  </React.StrictMode>,
)