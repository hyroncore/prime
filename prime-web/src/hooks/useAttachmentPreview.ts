import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { AttachmentDto } from '@/lib/types'

const PREVIEWABLE_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.txt',
  '.csv',
])

const PREVIEWABLE_CONTENT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'text/plain',
  'text/csv',
])

export function isPreviewableAttachment(
  attachment: Pick<AttachmentDto, 'fileName' | 'contentType'>,
): boolean {
  const fileName = attachment.fileName.toLowerCase()
  const extensionIndex = fileName.lastIndexOf('.')
  if (extensionIndex >= 0) {
    return PREVIEWABLE_EXTENSIONS.has(fileName.slice(extensionIndex))
  }

  const contentType = (attachment.contentType ?? '').split(';')[0].trim().toLowerCase()
  return PREVIEWABLE_CONTENT_TYPES.has(contentType)
}

export function useAttachmentPreview() {
  const [isOpening, setIsOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const openingRef = useRef(false)

  const openPreview = async (attachment: AttachmentDto) => {
    if (!isPreviewableAttachment(attachment)) {
      setError('هذا النوع من الملفات لا يدعم المعاينة.')
      return
    }

    if (openingRef.current) return
    openingRef.current = true
    setIsOpening(true)
    setError(null)

    const previewWindow = window.open('about:blank', '_blank')
    if (!previewWindow) {
      openingRef.current = false
      setIsOpening(false)
      setError('يرجى السماح بالنوافذ المنبثقة لفتح المعاينة.')
      return
    }

    try {
      previewWindow.opener = null
      const previewUrl = await api.attachments.createPreviewToken(attachment.id)
      previewWindow.location.assign(previewUrl)
    } catch {
      previewWindow.close()
      setError('تعذر فتح معاينة المرفق. حاول مرة أخرى.')
    } finally {
      openingRef.current = false
      setIsOpening(false)
    }
  }

  return { isOpening, error, openPreview }
}
