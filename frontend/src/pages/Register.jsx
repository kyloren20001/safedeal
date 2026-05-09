import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { register } from '../api/auth'
import { getApiErrorMessage } from '../api/errors'

export default function Register() {
  const [email, setEmail] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const nav = useNavigate()

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)

    if (!email || !password) {
      setError('Email и пароль обязательны')
      return
    }
    if (password !== password2) {
      setError('Пароли не совпадают')
      return
    }

    setLoading(true)
    try {
      // Формируем полезную нагрузку — отправляем только непустые поля
      const payload = {
        email,
        password,
        password_confirm: password2, // если сервер ожидает confirm
      }
      if (firstName) payload.first_name = firstName
      if (lastName) payload.last_name = lastName

      await register(payload)
      // Успешно — переходим на страницу входа
      alert('Успешная регистрация — войдите в систему')
      nav('/login')
    } catch (err) {
      console.error(err)
      setError(getApiErrorMessage(err, 'Ошибка при регистрации'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{maxWidth:420}}>
      <h2>Регистрация</h2>
      <form onSubmit={onSubmit}>
        <div style={{marginBottom:8}}>
          <input placeholder="email" value={email} onChange={e=>setEmail(e.target.value)} style={{width:'100%', padding:8}} />
        </div>
        <div style={{marginBottom:8, display:'flex', gap:8}}>
          <input placeholder="Имя (необязательно)" value={firstName} onChange={e=>setFirstName(e.target.value)} style={{flex:1, padding:8}} />
          <input placeholder="Фамилия (необязательно)" value={lastName} onChange={e=>setLastName(e.target.value)} style={{flex:1, padding:8}} />
        </div>
        <div style={{marginBottom:8}}>
          <input placeholder="Пароль" type="password" value={password} onChange={e=>setPassword(e.target.value)} style={{width:'100%', padding:8}} />
        </div>
        <div style={{marginBottom:8}}>
          <input placeholder="Подтвердите пароль" type="password" value={password2} onChange={e=>setPassword2(e.target.value)} style={{width:'100%', padding:8}} />
        </div>
        <button type="submit" disabled={loading}>{loading ? 'Регистрация...' : 'Зарегистрироваться'}</button>
        {error && <div style={{color:'red', marginTop:8}}>{error}</div>}
      </form>
    </div>
  )
}
