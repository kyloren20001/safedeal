import React from 'react'

export default function CommentList({ comments = [], user, onDelete }) {
  return (
    <ul style={{listStyle:'none', padding:0}}>
      {comments.map(c => (
        <li key={c.id} style={{background:'#fff', padding:12, borderRadius:6, marginBottom:8}}>
          <div style={{fontSize:13, color:'#6b7280'}}>Автор: {news.author_email ?? `#${news.author_id}`} — {c.created_at ? new Date(c.created_at).toLocaleString() : ''}</div>
          <div style={{marginTop:6}}>{c.content}</div>
          {user && (user.is_admin || user.id === c.author_id) && (
            <div style={{marginTop:8}}>
              <button onClick={() => onDelete(c.id)}>Удалить</button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
