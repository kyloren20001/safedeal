import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'

export default function Header({ user, setUser }) {
  const nav = useNavigate()

  async function onLogout() {
    try {
      await logout()
      setUser(null)
      nav('/')
    } catch (e) {
      console.error(e)
      alert('Ошибка при выходе')
    }
  }

  return (
    <header style={{ background: '#fff', padding: 12, borderBottom: '1px solid #e6e6e9' }}>
      <div
        className="container"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
      >
        {/* ЛЕВАЯ ЧАСТЬ */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Link to="/"><strong>SafeDeal</strong></Link>
          <Link to="/">Главная</Link>
          {(user?.is_verified || user?.is_admin) && <Link to="/create">Создать новость</Link>}
          {user && <Link to="/wallet">Wallet</Link>}
          {user && <Link to="/deals">SafeDeal</Link>}
        </div>

        {/* ПРАВАЯ ЧАСТЬ — только тут кнопки входа/регистрации */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {!user && (
            <>
              <Link to="/login"><button>Войти</button></Link>
              <Link to="/register"><button>Регистрация</button></Link>
            </>
          )}

          {user && (
            <>
              <span>Привет, {user.email} (id {user.id})</span>
              {user.is_admin && <span style={{ color: '#c53030' }}>admin</span>}
              <button onClick={onLogout}>Выйти</button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
