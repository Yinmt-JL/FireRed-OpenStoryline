import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { formatBytes } from '../../utils/format'

export default function Media() {
  const [count, setCount] = useState(0)
  const [size, setSize] = useState(0)

  const pickFiles = async () => {
    try {
      const res = await Taro.chooseMedia({
        count: 9,
        mediaType: ['image', 'video'],
        sourceType: ['album', 'camera']
      })
      const files = res.tempFiles || []
      setCount(files.length)
      setSize(files.reduce((sum, file) => sum + (file.size || 0), 0))
    } catch {
      // 用户取消选择
    }
  }

  return (
    <View className='page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>素材</View>
          <View className='page-sub'>P3 接入分片上传</View>
        </View>
      </View>

      <View className='card' style={{ padding: '32rpx' }}>
        <Text className='muted'>已选择 {count} 个文件</Text>
        <View className='tiny' style={{ marginTop: '8rpx' }}>
          合计 {formatBytes(size)}
        </View>
      </View>

      <Button className='btn-primary' style={{ marginTop: '32rpx' }} onClick={pickFiles}>
        选择文件
      </Button>
    </View>
  )
}
