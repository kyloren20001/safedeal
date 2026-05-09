import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, whoami } from '../api/auth'
import { getApiErrorMessage } from '../api/errors'

export default function Login({ setUser }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const nav = useNavigate()

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)
    try {
      await login(email, password)
      const u = await whoami()
      if (u && u.id) setUser(u)
      nav('/')
    } catch (err) {
      console.error(err)
      setError(getApiErrorMessage(err, 'Ошибка при логине'))
    }
  }

  return (
    <div style={{maxWidth:420}}>
      <h2>Войти</h2>
      <form onSubmit={onSubmit}>
        <div style={{marginBottom:8}}>
          <input placeholder="email" value={email} onChange={e=>setEmail(e.target.value)} style={{width:'100%', padding:8}} />
        </div>
        <div style={{marginBottom:8}}>
          <input placeholder="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} style={{width:'100%', padding:8}} />
        </div>
        <button type="submit">Login</button>
        {error && <div style={{color:'red', marginTop:8}}>{error}</div>}
      </form>
    </div>
  )
}
