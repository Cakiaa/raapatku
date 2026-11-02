import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatMonth } from '@/lib/format'

const COLORS = { active: '#f97316', completed: '#1b3d8c', cancelled: '#c7d0e1' }

export function MeetingTrendChart({ data }) {
  const rows = data.map((d) => ({
    month: formatMonth(d.month),
    Selesai: d.completed,
    'Terjadwal/aktif': Math.max(0, d.total - d.completed - d.cancelled),
    Dibatalkan: d.cancelled,
  }))

  return (
    <div className="h-64 w-full" role="img" aria-label="Grafik jumlah rapat per bulan, enam bulan terakhir">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="#dfe5f0" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: '#5a6a85', fontSize: 12 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#8593ab', fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: '#f4f6fb' }}
            contentStyle={{ borderRadius: 10, border: '1px solid #dfe5f0', fontSize: 12 }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar dataKey="Selesai" stackId="a" fill={COLORS.completed} />
          <Bar dataKey="Terjadwal/aktif" stackId="a" fill={COLORS.active} />
          <Bar dataKey="Dibatalkan" stackId="a" fill={COLORS.cancelled} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
