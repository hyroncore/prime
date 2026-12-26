import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select } from '@base-ui/react/select'

interface WorkflowPaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}

export function WorkflowPagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: WorkflowPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, total)

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-3">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        عرض {start}–{end} من إجمالي {total}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="workflow-page-size" className="text-xs text-muted-foreground">
          لكل صفحة
        </Label>
        <Select.Root
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <Select.Trigger id="workflow-page-size" data-slot="base-select-trigger" className="h-11 w-24">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner sideOffset={4}>
              <Select.Popup data-slot="base-select-popup">
                <Select.List data-slot="base-select-list">
                  {[25, 50, 100].map((size) => (
                    <Select.Item key={size} value={String(size)} data-slot="base-select-item">
                      <Select.ItemText>{size}</Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <Button
          type="button"
          variant="outline"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="h-11"
        >
          السابق
        </Button>
        <span className="min-w-20 text-center text-xs text-muted-foreground" aria-live="polite">
          صفحة {page} من {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="h-11"
        >
          التالي
        </Button>
      </div>
    </div>
  )
}
