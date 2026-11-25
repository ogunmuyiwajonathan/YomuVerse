import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { toast } from '@/store/toasts'
import { isArchiveName } from '@shared/local'

/**
 * FR-DL-05: a `.cbz` or `.zip` dropped anywhere on the window opens in the local reader.
 *
 * The drop is captured by the shell rather than by one screen, so it works from the Library as
 * well as from an empty Discover page — the SRS asks for a window-level gesture. Files whose
 * real path Electron refuses to hand over are read as bytes instead, which costs one copy of the
 * archive in memory but keeps the gesture working.
 */
export function ArchiveDropTarget() {
  const navigate = useNavigate()
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0

    const hasFiles = (event: DragEvent): boolean =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files')

    const onDragEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }

    const onDragOver = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }

    const onDragLeave = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }

    const onDrop = (event: DragEvent): void => {
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length === 0) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const archive = files.find((file) => isArchiveName(file.name))
      if (!archive) {
        toast.error(
          'That file is not a .cbz or .zip',
          'Drop a comic archive; folders are not supported yet.'
        )
        return
      }
      void open(archive)
    }

    async function open(file: File): Promise<void> {
      try {
        // Bytes, not a filesystem path: `getPathForFile` is another slice's bridge and the drop
        // must work without it. The archive cap (512 MB) bounds what one drop can copy.
        const result = await window.api.openArchiveBytes(
          file.name,
          new Uint8Array(await file.arrayBuffer())
        )
        if (!result.ok) {
          toast.error('Could not open that archive', result.message)
          return
        }
        navigate(`/local/read/${result.archive.id}`)
      } catch (error) {
        toast.error(
          'Could not open that archive',
          error instanceof Error ? error.message : 'The file could not be read.'
        )
      }
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [navigate])

  if (!dragging) return null

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-8">
      <div className="rounded-2xl border-2 border-dashed border-white/60 px-10 py-8 text-center text-white shadow-xl">
        <p className="text-lg font-medium">Drop a .cbz or .zip to read it</p>
        <p className="mt-1 text-sm text-white/70">
          It opens in the reader; nothing is added to your library.
        </p>
      </div>
    </div>
  )
}
