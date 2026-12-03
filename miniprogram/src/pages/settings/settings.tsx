import { View, Text, Input, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import {
  getAccessToken,
  getApiBaseUrl,
  resetConfig,
  setAccessToken,
  setApiBaseUrl
} from '../../utils/config'
import { saveSessionIndex } from '../../store/sessionStore'
import './settings.scss'

export default function Settings() {
  const [apiBaseUrl, setApiBaseUrlState] = useState(getApiBaseUrl())
  const [token, setTokenState] = useState(getAccessToken())

  const handleSave = () => {
    setApiBaseUrl(apiBaseUrl)
    setAccessToken(token)
    Taro.showToast({ title: '已保存', icon: 'success' })
  }

  const handleClear = () => {
    Taro.showModal({
      title: '清除本地缓存',
      content: '将清空会话索引与自定义配置，确定继续？',
      success: (res) => {
        if (!res.confirm) return
        resetConfig()
        saveSessionIndex([])
        setApiBaseUrlState(getApiBaseUrl())
        setTokenState(getAccessToken())
        Taro.showToast({ title: '已清除', icon: 'none' })
      }
    })
  }

  return (
    <View className='page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>我的</View>
          <View className='page-sub'>连接与本地设置</View>
        </View>
      </View>

      <View className='section-label'>服务端</View>
      <View className='card settings-card'>
        <View className='field'>
          <Text className='field-label'>接口地址</Text>
          <Input
            className='field-input'
            value={apiBaseUrl}
            placeholder='http://127.0.0.1:7860'
            placeholderStyle='color:#64748B'
            onInput={(e) => setApiBaseUrlState(e.detail.value)}
          />
        </View>
        <View className='field'>
          <Text className='field-label'>访问 Token</Text>
          <Input
            className='field-input'
            value={token}
            password
            placeholder='X-App-Token'
            placeholderStyle='color:#64748B'
            onInput={(e) => setTokenState(e.detail.value)}
          />
        </View>
      </View>
      <View className='note'>Token 仅保存在本机缓存，不会上传到任何第三方。</View>

      <View className='actions'>
        <Button className='btn-primary' onClick={handleSave}>
          保存设置
        </Button>
        <Button className='btn-ghost danger' onClick={handleClear}>
          清除本地缓存
        </Button>
      </View>

      <View className='section-label'>关于</View>
      <View className='card about-card'>
        <View className='row-between about-row'>
          <Text className='muted'>OpenStoryline 小程序</Text>
          <Text className='tiny'>v0.1.0 · P1</Text>
        </View>
        <View className='row-between about-row'>
          <Text className='muted'>运行模式</Text>
          <Text className='tiny'>个人自用 · 未上架</Text>
        </View>
      </View>
    </View>
  )
}
