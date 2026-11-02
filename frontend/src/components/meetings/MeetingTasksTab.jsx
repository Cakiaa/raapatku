import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { followUpsApi } from '@/api/followUpsApi'
import { errorMessage } from '@/api/axios'
import { Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { TaskTable } from '@/components/followups/TaskTable'
import { TaskFormDialog } from '@/components/followups/TaskFormDialog'

export function MeetingTasksTab({ meeting }) {
  const [creating, setCreating] = useState(false)
  const query = useQuery({
    queryKey: ['follow-ups', { meeting_id: meeting.id }],
    queryFn: () => followUpsApi.list({ meeting_id: meeting.id, per_page: 100 }),
  })

  return (
    <Card>
      <CardHeader
        title="Tindak lanjut rapat"
        description="Dibuat otomatis saat notulensi diterbitkan, atau ditambahkan manual oleh Admin."
        action={query.data?.can_manage && <Button size="sm" onClick={() => setCreating(true)}><Plus aria-hidden /> Tugas</Button>}
      />
      {query.isPending ? (
        <Skeleton className="m-5 h-24" />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
      ) : query.data.data.length ? (
        <TaskTable tasks={query.data.data} showMeeting={false} />
      ) : (
        <EmptyState compact title="Belum ada tugas tindak lanjut" />
      )}
      <TaskFormDialog open={creating} onOpenChange={setCreating} meetingId={meeting.id} />
    </Card>
  )
}
