import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'

export default function Preview() {
  const router = useRouter()
  const sessionId = (router.params?.sessionId as string) || ''

  return (
    <View className='page'>
      <View className='page-header'>
        <View>
          <View className='page-title'>成片预览</View>
          <View className='page-sub'>会话 {sessionId ? sessionId.slice(0, 8) : '未指定'}</View>
        </View>
      </View>

      <View className='card empty' style={{ padding: '72rpx 32rpx' }}>
        <View className='empty-icon'>▶</View>
        <View className='empty-title'>还没有成片</View>
        <View className='empty-desc'>P3 接入视频播放与保存相册</View>
      </View>

      <Button className='btn-ghost' style={{ marginTop: '32rpx' }} onClick={() => Taro.navigateBack()}>
        返回对话
      </Button>
    </View>
  )
}
