import type { PickedFile } from '../../types/api'

function basename(path: string): string {
  return (path || '').split(/[\\/]/).pop() || `media-${Date.now()}`
}

/** H5 端通过隐藏的 <input type="file"> 选择图片/视频 */
export function pickMedia(count = 9): Promise<PickedFile[]> {
  if (typeof document === 'undefined') return Promise.resolve([])

  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*,video/*'
    input.multiple = count > 1
    input.style.position = 'fixed'
    input.style.left = '-9999px'

    const finish = (files: File[]) => {
      input.remove()
      resolve(
        files.map((file) => ({
          name: basename(file.name),
          size: file.size,
          source: file
        }))
      )
    }

    input.addEventListener('change', () => finish(Array.from(input.files || [])), {
      once: true
    })
    input.addEventListener('cancel', () => finish([]), { once: true })

    document.body.appendChild(input)
    input.click()
  })
}
