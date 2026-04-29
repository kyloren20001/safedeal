import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { fetchNewsById, deleteNews as apiDeleteNews } from '../api/news'
import { postComment, deleteComment as apiDeleteComment } from '../api/comments'

export default function NewsPage({ user }) {
  const { id } = useParams()
  const nav = useNavigate()
  const [news, setNews] = useState(null)
  const [commentText, setCommentText] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetchNewsById(id).then(setNews).catch(console.error).finally(()=>setLoading(false))
  }, [id])

  async function onPostComment() {
    if (!commentText) return
    try {
      const created = await postComment(id, commentText)
      setNews(prev => ({ ...prev, comments: [...(prev.comments || []), created] }))
      setCommentText('')
    } catch (e) {
      console.error(e)
      alert(e.response?.data?.detail || 'Ошибка при отправке')
    }
  }

  async function onDeleteComment(commentId) {
    try {
      await apiDeleteComment(id, commentId)
      setNews(prev => ({ ...prev, comments: prev.comments.filter(c => c.id !== commentId) }))
    } catch (e) {
      console.error(e)
      alert('Ошибка при удалении')
    }
  }

  async function onDeleteNews() {
    if (!confirm('Удалить новость?')) return
    try {
      await apiDeleteNews(id)
      nav('/')
    } catch (e) {
      console.error(e)
      alert('Не удалось удалить')
    }
  }

  if (loading) return <div>Loading...</div>
  if (!news) return <div>Новость не найдена</div>

  return (
    <div>
      <h1>{news.title}</h1>
      <div style={{color:'#6b7280', marginBottom:12}}>Автор: {news.author_email ?? `#${news.author_id}`} — {news.created_at ? new Date(news.created_at).toLocaleString() : ''}</div>
      <article style={{background:'#fff', padding:16, borderRadius:8}}>{news.content}</article>

      <div style={{marginTop:18}}>
        {(user && (user.is_admin || user.id === news.author_id)) && (
          <div style={{marginBottom:12}}>
            <button onClick={()=>nav(`/create?edit=${news.id}`)} style={{marginRight:8}}>Редактировать</button>
            <button onClick={onDeleteNews}>Удалить</button>
          </div>
        )}

        <h3>Комментарии</h3>
        <ul style={{paddingLeft:0, listStyle:'none'}}>
          {(news.comments || []).map(c => (
            <li key={c.id} style={{background:'#fff', padding:12, borderRadius:6, marginBottom:8}}>
              <div style={{fontSize:13, color:'#6b7280'}}>Автор: {c.author_email ?? `#${c.author_id}`} — {c.created_at ? new Date(c.created_at).toLocaleString() : ''}</div>
              <div style={{marginTop:6}}>{c.content}</div>
              {user && (user.is_admin || user.id === c.author_id) && (
                <div style={{marginTop:8}}>
                  <button onClick={() => onDeleteComment(c.id)}>Удалить</button>
                </div>
              )}
            </li>
          ))}
        </ul>

        {user ? (
          <div style={{marginTop:12}}>
            <textarea rows="4" style={{width:'100%'}} value={commentText} onChange={e=>setCommentText(e.target.value)} />
            <button onClick={onPostComment} style={{marginTop:8}}>Отправить</button>
          </div>
        ) : (
          <div>Войдите, чтобы оставить комментарий</div>
        )}
      </div>
    </div>
  )
}
