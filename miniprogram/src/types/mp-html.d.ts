import 'react'

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'mp-html': Record<string, unknown>
    }
  }
}
