import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import luxonPlugin from '@fullcalendar/luxon3'
import idLocale from '@fullcalendar/core/locales/id'

export function MeetingCalendar({ events, timeZone = 'Asia/Jakarta', onEventClick }) {
  return (
    <FullCalendar
      // Plugin luxon agar zona waktu bernama (Asia/Jakarta) dihitung benar, bukan zona browser.
      plugins={[dayGridPlugin, timeGridPlugin, luxonPlugin]}
      locale={idLocale}
      timeZone={timeZone}
      initialView="dayGridMonth"
      headerToolbar={{ left: 'title', center: '', right: 'prev,today,next dayGridMonth,timeGridWeek' }}
      height="auto"
      dayMaxEvents={2}
      eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
      events={events.map((e) => ({
        id: String(e.id),
        title: e.title,
        start: e.start,
        end: e.end,
        classNames: e.status === 'cancelled' ? ['is-cancelled'] : [],
        extendedProps: e,
      }))}
      eventClick={onEventClick ? (info) => onEventClick(info.event.extendedProps) : undefined}
    />
  )
}
