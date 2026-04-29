import React from 'react'
import { Link } from 'react-router-dom'

export default function NewsList({ items = [] }) {
  return (
    <ul style={{listStyle:'none', padding:0}}>
      {items.map(n => (
        <li key={n.id} style={{background:'#fff', padding:16, marginBottom:12, borderRadius:8}}>
          <Link to={`/news/${n.id}`}><h3 style={{margin:0}}>{n.title}</h3></Link>
          <div style={{color:'#6b7280', fontSize:13}}>Автор: {news.author_email ?? `#${news.author_id}`} — {n.created_at ? new Date(n.created_at).toLocaleString() : ''}</div>
        </li>
      ))}
    </ul>
  )
}
