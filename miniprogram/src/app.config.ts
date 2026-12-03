export default defineAppConfig({
  pages: [
    'pages/index/index',
    'pages/settings/settings',
    'pages/chat/chat',
    'pages/media/media',
    'pages/preview/preview'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#0F172A',
    navigationBarTitleText: 'OpenStoryline',
    navigationBarTextStyle: 'white',
    backgroundColor: '#0F172A'
  },
  tabBar: {
    color: '#64748B',
    selectedColor: '#EC4899',
    backgroundColor: '#0F172A',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '创作',
        iconPath: 'assets/tabbar/home.png',
        selectedIconPath: 'assets/tabbar/home-active.png'
      },
      {
        pagePath: 'pages/settings/settings',
        text: '我的',
        iconPath: 'assets/tabbar/user.png',
        selectedIconPath: 'assets/tabbar/user-active.png'
      }
    ]
  }
})
