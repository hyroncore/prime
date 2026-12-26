import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { TabKey, WorkflowCounts } from './workflowTypes'
import { TABS } from './workflowTypes'

interface WorkflowTabsProps {
  activeTab: TabKey
  onChange: (tab: TabKey) => void
  counts: WorkflowCounts | null
}

export function WorkflowTabs({ activeTab, onChange, counts }: WorkflowTabsProps) {
  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => onChange(value as TabKey)}
      dir="rtl"
    >
      <TabsList
        aria-label="تصفية الطلبات حسب مرحلة سير العمل"
        className="grid w-full grid-cols-2 gap-1 rounded-lg bg-muted/60"
      >
        {TABS.map((tab) => (
          <TabsTrigger
            key={tab.key}
            value={tab.key}
            className="gap-2 whitespace-normal font-semibold"
          >
            <span>{tab.label}</span>
            {counts && (
              <span className="min-w-6 rounded-full bg-muted px-1.5 py-0.5 text-[length:var(--text-control-xs)] font-bold tabular-nums text-muted-foreground">
                {counts[tab.key]}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
