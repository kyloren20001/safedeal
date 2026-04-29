import React, { useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import Home from './pages/Home'
import NewsPage from './pages/NewsPage'
import Login from './pages/Login'
import CreateNews from './pages/CreateNews'
import Header from './components/Header'
import { whoami } from './api/auth'
import Register from './pages/Register'
import Wallet from './pages/Wallet'
import Deals from './pages/Deals'

export default function App() {
  const [user, setUser] = useState(null)
  const [loadingUser, setLoadingUser] = useState(true)

    useEffect(() => {
    async function load() {
      try {
        const data = await whoami()
        const userObj = data?.id ? data : data?.user_resolved ? data.user_resolved : null;
        if (userObj && userObj.id) setUser(userObj)
        else setUser(null)
      } catch (e) {
        setUser(null)
      } finally {
        setLoadingUser(false)
      }
    }
    load()
  }, [])


  if (loadingUser) {
    return <div className="container">Loading...</div>
  }

  return (
    <div>
      <Header user={user} setUser={setUser} />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/news/:id" element={<NewsPage user={user} />} />
          <Route path="/login" element={<Login setUser={setUser} />} />
          <Route path="/create" element={<CreateNews user={user} />} />
          <Route path="/register" element={<Register />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/deals" element={<Deals />} />
          <Route path="/safedeal" element={<Deals />} />
          <Route path="/safeDeal" element={<Deals />} />
        </Routes>
      </main>
    </div>
  )
}
