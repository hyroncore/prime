import { useEffect, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'

function carriesFiles(dataTransfer: DataTransfer | null): boolean {
  return Boolean(dataTransfer && Array.from(dataTransfer.types).includes('Files'))
}

export function useFileDropzone(
  onFiles: (files: File[]) => void,
  disabled = false,
) {
  const [isDragOver, setIsDragOver] = useState(false)
  const depthRef = useRef(0)

  useEffect(() => {
    const reset = () => {
      depthRef.current = 0
      setIsDragOver(false)
    }

    if (disabled) {
      reset()
      return
    }

    const preventFileDrag = (event: DragEvent) => {
      if (carriesFiles(event.dataTransfer)) event.preventDefault()
    }
    const handleDrop = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      event.preventDefault()
      reset()
    }
    const resetDrag = () => reset()

    window.addEventListener('dragover', preventFileDrag)
    window.addEventListener('drop', handleDrop)
    window.addEventListener('dragend', resetDrag)
    return () => {
      window.removeEventListener('dragover', preventFileDrag)
      window.removeEventListener('drop', handleDrop)
      window.removeEventListener('dragend', resetDrag)
    }
  }, [disabled])

  const onDragEnter = (event: ReactDragEvent) => {
    if (disabled || !carriesFiles(event.dataTransfer)) return
    event.preventDefault()
    depthRef.current += 1
    setIsDragOver(true)
  }

  const onDragOver = (event: ReactDragEvent) => {
    if (disabled || !carriesFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const onDragLeave = (event: ReactDragEvent) => {
    if (disabled || !carriesFiles(event.dataTransfer)) return
    event.preventDefault()
    depthRef.current = Math.max(0, depthRef.current - 1)
    if (depthRef.current === 0) setIsDragOver(false)
  }

  const onDrop = (event: ReactDragEvent) => {
    if (disabled || !carriesFiles(event.dataTransfer)) return
    event.preventDefault()
    depthRef.current = 0
    setIsDragOver(false)
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length === 0) return
    onFiles(files)
  }

  return { isDragOver, handlers: { onDragEnter, onDragOver, onDragLeave, onDrop } }
}
