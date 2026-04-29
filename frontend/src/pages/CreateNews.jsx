import React, { useState, useEffect } from 'react'
import { createNews, updateNews, fetchNewsById } from '../api/news'
import { useNavigate, useSearchParams } from 'react-router-dom'

export default function CreateNews({ user }) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [editable, setEditable] = useState(false)
  const [params] = useSearchParams()
  const editId = params.get('edit')
  const nav = useNavigate()

  useEffect(() => {
    if (editId) {
      fetchNewsById(editId).then(n => {
        setTitle(n.title)
        setContent(n.content)
        setEditable(!!n.editable)
      }).catch(console.error)
    }
  }, [editId])

  async function onSubmit(e) {
    e.preventDefault()
    if (!user) {
      alert('Login required')
      return
    }
    try {
      if (editId) {
        await updateNews(editId, { title, content, editable })
      } else {
        await createNews({ title, content, editable })
      }
      nav('/')
    } catch (e) {
      console.error(e)
      alert(e.response?.data?.detail || 'Ошибка')
    }
  }

  if (!user) return <div>Только авторизованные пользователи</div>
  if (!user.is_verified && !user.is_admin) return <div>Только верифицированные авторы могут создавать новости</div>

  return (
    <div style={{maxWidth:720}}>
      <h2>{editId ? 'Редактировать' : 'Создать'} новость</h2>
      <form onSubmit={onSubmit}>
        <div style={{marginBottom:8}}>
          <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Заголовок" style={{width:'100%', padding:8}} />
        </div>
        <div style={{marginBottom:8}}>
          <textarea value={content} onChange={e=>setContent(e.target.value)} placeholder="Контент" rows="10" style={{width:'100%', padding:8}} />
        </div>
        <div style={{marginBottom:12}}>
          <label><input type="checkbox" checked={editable} onChange={e=>setEditable(e.target.checked)} /> editable</label>
        </div>
        <button type="submit">Сохранить</button>
      </form>
    </div>
  )
}
