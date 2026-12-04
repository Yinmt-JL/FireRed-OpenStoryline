import { defineConfig } from '@tarojs/cli'
import * as path from 'path'
import devConfig from './dev'
import prodConfig from './prod'

const isH5 = process.env.TARO_ENV === 'h5'
const isDev = process.env.NODE_ENV === 'development'
// H5 产物单独输出，避免 build:h5 覆盖小程序 dist/
const outputRoot = isH5 ? 'dist-h5' : 'dist'
// 本地开发代理目标，可用 OS_API_TARGET 环境变量覆盖
const apiTarget = process.env.OS_API_TARGET || 'http://81.70.12.35:7860'

export default defineConfig(async (merge) => {
  const copyPatterns = [{ from: 'src/assets', to: `${outputRoot}/assets` }]
  if (!isH5) {
    copyPatterns.push({
      from: 'node_modules/mp-html/dist/mp-weixin',
      to: `${outputRoot}/components/mp-html`
    })
  }

  const baseConfig = {
    projectName: 'openstoryline-miniprogram',
    date: '2026-12-3',
    designWidth: 750,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      828: 1.81 / 2
    },
    sourceRoot: 'src',
    outputRoot,
    plugins: [],
    defineConstants: {},
    copy: {
      patterns: copyPatterns,
      options: {}
    },
    framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: { enable: false }
    },
    cache: { enable: false },
    mini: {
      // marked 源码含 class fields（static xxx = ...），微信真机引擎不支持，
      // 需让 Taro 用 babel 转译该依赖
      compile: {
        include: [path.resolve(__dirname, '..', 'node_modules/marked')]
      },
      postcss: {
        pxtransform: { enable: true, config: {} },
        url: { enable: true, config: { limit: 1024 } },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]'
          }
        }
      }
    },
    h5: {
      // 生产构建挂载在 /m/ 子路径下（部署方案 A）；开发态用根路径
      publicPath: isDev ? '/' : '/m/',
      staticDirectory: 'static',
      // marked 使用 class 私有字段（#xxx），需交给 babel 转译以兼容旧版浏览器
      compile: {
        include: [path.resolve(__dirname, '..', 'node_modules/marked')]
      },
      router: {
        // hash 路由，无需服务端做 SPA 回退配置
        mode: 'hash'
      },
      devServer: {
        port: 10086,
        proxy: {
          '/api': { target: apiTarget, changeOrigin: true },
          '/ws': { target: apiTarget.replace(/^http/, 'ws'), changeOrigin: true, ws: true }
        }
      },
      postcss: {
        autoprefixer: { enable: true, config: {} },
        pxtransform: { enable: true, config: {} },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]'
          }
        }
      }
    }
  }

  if (process.env.NODE_ENV === 'development') {
    return merge({}, baseConfig, devConfig)
  }
  return merge({}, baseConfig, prodConfig)
})
