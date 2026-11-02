import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import luxonPlugin from '@fullcalendar/luxon3'
import idLocale from '@fullcalendar/core/locales/id'
import { meetingsApi } from '@/api/meetingsApi'
import { errorMessage } from '@/api/axios'
import { useReferences } from '@/hooks/useReferences'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardBody } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/states'

export default function CalendarPage() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { data: refs } = useReferences()
  const [range, setRange] = useState(null)
  const tz = refs?.timezone ?? 'Asia/Jakarta'
  const isMobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches

  const query = useQuery({
    queryKey: ['meetings-calendar', range],
    queryFn: () => meetingsApi.calendar(range),
    enabled: Boolean(range),
    placeholderData: keepPreviousData,
  })

  return (
    <div>
      <PageHeader
        title="Kalender rapat"
        description={hasPermission('meetings.create') ? 'Klik tanggal untuk menjadwalkan rapat pada hari itu.' : 'Rapat yang melibatkan Anda.'}
        actions={hasPermission('meetings.create') && <Button asChild><Link to="/meetings/new">Rapat baru</Link></Button>}
      />
      <Card>
        <CardBody className="pt-5">
          {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />}
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, luxonPlugin]}
            locale={idLocale}
            timeZone={tz}
            initialView={isMobile ? 'listMonth' : 'dayGridMonth'}
            headerToolbar={isMobile
              ? { left: 'prev,next', center: 'title', right: 'listMonth,dayGridMonth' }
              : { left: 'title', center: '', right: 'prev,today,next dayGridMonth,timeGridWeek,listMonth' }}
            height="auto"
            dayMaxEvents={3}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            datesSet={(info) => setRange({ start: info.start.toISOString(), end: info.end.toISOString() })}
            events={(query.data ?? []).map((e) => ({
              id: String(e.id),
              title: e.title,
              start: e.start,
              end: e.end,
              classNames: e.status === 'cancelled' ? ['is-cancelled'] : [],
            }))}
            eventClick={(info) => navigate(`/meetings/${info.event.id}`)}
            dateClick={hasPermission('meetings.create') ? (info) => navigate(`/meetings/new?date=${info.dateStr.slice(0, 10)}`) : undefined}
          />
        </CardBody>
      </Card>
    </div>
  )
}
