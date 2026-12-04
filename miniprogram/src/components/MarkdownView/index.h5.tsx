import { useMemo } from 'react'
import { marked } from 'marked'
import './index.scss'

marked.setOptions({
  gfm: true,
  breaks: true
})

const CARET_HTML = '<span style="color:#EC4899">▍</span>'

interface Props {
  content: string
  streaming?: boolean
}

export default function MarkdownView({ content, streaming }: Props) {
  const html = useMemo(() => {
    const parsed = marked.parse(content || '') as string
    return streaming ? `${parsed}${CARET_HTML}` : parsed
  }, [content, streaming])

  return <div className='md-view md-html' dangerouslySetInnerHTML={{ __html: html }} />
}
