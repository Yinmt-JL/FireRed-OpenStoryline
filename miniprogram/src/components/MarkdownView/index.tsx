import { View } from '@tarojs/components'
import { useMemo } from 'react'
import { marked } from 'marked'
import './index.scss'

marked.setOptions({
  gfm: true,
  breaks: true
})

const CONTAINER_STYLE =
  'color:#F8FAFC;font-size:28rpx;line-height:1.7;word-break:break-word;'

const TAG_STYLE = {
  pre: 'background:#0B1220;border:1rpx solid rgba(255,255,255,0.08);border-radius:12rpx;padding:20rpx;overflow:auto;margin:12rpx 0;',
  code: 'font-family:Consolas,Monaco,monospace;font-size:24rpx;color:#CBD5E1;',
  a: 'color:#F9A8D4;',
  blockquote:
    'border-left:4rpx solid rgba(236,72,153,0.4);margin:12rpx 0;padding:8rpx 0 8rpx 20rpx;color:#94A3B8;'
}

const CARET_HTML = '<span style="color:#EC4899">▍</span>'

interface Props {
  content: string
  streaming?: boolean
}

export default function MarkdownView({ content, streaming }: Props) {
  const html = useMemo(() => {
    const parsed = marked.parse(content || '', { async: false }) as string
    return streaming ? `${parsed}${CARET_HTML}` : parsed
  }, [content, streaming])

  return (
    <View className='md-view'>
      <mp-html
        content={html}
        containerStyle={CONTAINER_STYLE}
        tagStyle={TAG_STYLE}
        copyLink
        selectable
      />
    </View>
  )
}
