import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@base-ui/react/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@base-ui/react/select'
import { formatDate, toDateKey } from '@/lib/format'
import { useAppStore } from '@/store/useAppStore'
import type { WorkflowFilters as WorkflowFilterValues } from './workflowTypes'

interface WorkflowFiltersProps {
  values: WorkflowFilterValues
  onChange: (values: Partial<WorkflowFilterValues>) => void
  onClear: () => void
}

const ALL_VALUE = 'all'

function parseDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00`) : undefined
}

export function WorkflowFilters({ values, onChange, onClear }: WorkflowFiltersProps) {
  const plants = useAppStore((state) => state.plants)
  const sectors = useAppStore((state) => state.sectors)
  const hasFilters = Object.values(values).some((value) => value !== null && value !== '')
  const fromDate = parseDate(values.from)
  const toDate = parseDate(values.to)

  return (
    <Card className="shadow-none">
      <CardContent className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="space-y-1.5 sm:col-span-2 xl:col-span-2">
          <Label htmlFor="workflow-search" className="text-xs font-bold">
            البحث
          </Label>
          <Input
            id="workflow-search"
            value={values.search}
            onChange={(event) => onChange({ search: event.target.value })}
            placeholder="المعرف أو المرجع أو العنوان..."
            className="h-11 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="workflow-plant" className="text-xs font-bold">
            المصنع
          </Label>
          <Select.Root
            value={values.plantId ? String(values.plantId) : ALL_VALUE}
            onValueChange={(value) =>
              onChange({ plantId: value === ALL_VALUE ? null : Number(value) })
            }
            itemToStringLabel={(value) => {
              if (value === ALL_VALUE) return 'كل المصانع'
              const plant = plants.find((item) => String(item.id) === String(value))
              return plant
                ? `${plant.plantName} [${plant.shortCode}]`
                : String(value ?? '')
            }}
          >
            <Select.Trigger
              id="workflow-plant"
              data-slot="base-select-trigger"
              className="h-11 w-full text-sm"
            >
              <Select.Value placeholder="كل المصانع" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner sideOffset={4}>
                <Select.Popup data-slot="base-select-popup">
                  <Select.List data-slot="base-select-list">
                    <Select.Item value={ALL_VALUE} data-slot="base-select-item">
                      <Select.ItemText>كل المصانع</Select.ItemText>
                    </Select.Item>
                    {plants.map((plant) => (
                      <Select.Item
                        key={plant.id}
                        value={String(plant.id)}
                        data-slot="base-select-item"
                      >
                        <Select.ItemText>
                          {plant.plantName} [{plant.shortCode}]
                        </Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="workflow-sector" className="text-xs font-bold">
            القسم
          </Label>
          <Select.Root
            value={values.sectorCode ?? ALL_VALUE}
            onValueChange={(value) =>
              onChange({ sectorCode: value === ALL_VALUE ? null : value })
            }
            itemToStringLabel={(value) => {
              if (value === ALL_VALUE) return 'كل الأقسام'
              const sector = sectors.find((item) => item.code === String(value))
              return sector
                ? `${sector.code} - ${sector.nameArabic}`
                : String(value ?? '')
            }}
          >
            <Select.Trigger
              id="workflow-sector"
              data-slot="base-select-trigger"
              className="h-11 w-full text-sm"
            >
              <Select.Value placeholder="كل الأقسام" />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner sideOffset={4}>
                <Select.Popup data-slot="base-select-popup">
                  <Select.List data-slot="base-select-list">
                    <Select.Item value={ALL_VALUE} data-slot="base-select-item">
                      <Select.ItemText>كل الأقسام</Select.ItemText>
                    </Select.Item>
                    {sectors.map((sector) => (
                      <Select.Item
                        key={sector.code}
                        value={sector.code}
                        data-slot="base-select-item"
                      >
                        <Select.ItemText>
                          {sector.code} — {sector.nameArabic}
                        </Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:col-span-2 xl:col-span-5 xl:grid-cols-[1fr_1fr_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="workflow-received-from" className="text-xs font-bold">
              تاريخ الاستلام من
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  id="workflow-received-from"
                  aria-label={`تاريخ الاستلام من: ${values.from ? formatDate(values.from) : 'اختر تاريخاً'}`}
                  className="h-11 w-full justify-start text-start text-sm font-normal"
                >
                  {values.from ? formatDate(values.from) : 'اختر تاريخاً'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={parseDate(values.from)}
                  onSelect={(date) => onChange({ from: date ? toDateKey(date) : null })}
                  disabled={(date) => Boolean(toDate && date > toDate)}
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="workflow-received-to" className="text-xs font-bold">
              تاريخ الاستلام إلى
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  id="workflow-received-to"
                  aria-label={`تاريخ الاستلام إلى: ${values.to ? formatDate(values.to) : 'اختر تاريخاً'}`}
                  className="h-11 w-full justify-start text-start text-sm font-normal"
                >
                  {values.to ? formatDate(values.to) : 'اختر تاريخاً'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={parseDate(values.to)}
                  onSelect={(date) => onChange({ to: date ? toDateKey(date) : null })}
                  disabled={(date) => Boolean(fromDate && date < fromDate)}
                />
              </PopoverContent>
            </Popover>
          </div>

          {hasFilters && (
            <div className="col-span-2 flex items-end xl:col-span-1">
              <Button
                type="button"
                variant="ghost"
                onClick={onClear}
                className="h-11 w-full text-sm font-semibold text-muted-foreground"
              >
                مسح عوامل التصفية
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
