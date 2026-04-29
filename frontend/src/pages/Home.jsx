import React, { useEffect, useState } from 'react'
import { fetchNews } from '../api/news'
import { Link } from 'react-router-dom'

export default function Home() {
  const [news, setNews] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchNews().then((data) => {
      setNews(data || [])
    }).catch(err => {
      console.error(err)
      setNews([])
    }).finally(() => setLoading(false))
  }, [])

  return (
    <div>
      <h1>Новости</h1>
      {loading && <div>Загрузка...</div>}
      {!loading && news.length === 0 && <div>Новостей нет</div>}
      <ul style={{listStyle:'none', padding:0}}>
        {news.map(n => (
          <li key={n.id} style={{background:'#fff', padding:16, marginBottom:12, borderRadius:8, boxShadow:'0 1px 3px rgba(0,0,0,0.05)'}}>
            <Link to={`/news/${n.id}`}>
              <h3 style={{margin:'0 0 6px 0'}}>{n.title}</h3>
            </Link>
            <div style={{color:'#6b7280', fontSize:13}}>Автор: {n.author_email ?? `#${n.author_id}`} — {n.created_at ? new Date(n.created_at).toLocaleString() : ''}</div>
            <p style={{marginTop:8}}>{n.content?.slice(0,220)}{n.content && n.content.length > 220 ? '…' : ''}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
