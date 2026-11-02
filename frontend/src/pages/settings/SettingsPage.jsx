import { departmentsApi, positionsApi } from '@/api/masterApi'
import { departmentSchema, positionSchema } from '@/schemas/userSchemas'
import { useReferences } from '@/hooks/useReferences'
import { PageHeader } from '@/components/ui/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { MasterDataTab } from '@/components/settings/MasterDataTab'
import { useQueryParams } from '@/hooks/useQueryParams'

export default function SettingsPage() {
  const [params, setParams] = useQueryParams({ tab: 'departments' })

  return (
    <div>
      <PageHeader title="Pengaturan" description="Master data bidang & jabatan, serta informasi instansi." />
      <Tabs value={params.tab} onValueChange={(tab) => setParams({ tab })}>
        <TabsList className="mb-5">
          <TabsTrigger value="departments">Bidang</TabsTrigger>
          <TabsTrigger value="positions">Jabatan</TabsTrigger>
          <TabsTrigger value="system">Instansi</TabsTrigger>
        </TabsList>
        <TabsContent value="departments">
          <MasterDataTab kind="department" api={departmentsApi} queryKey="departments" schema={departmentSchema} label="Bidang" />
        </TabsContent>
        <TabsContent value="positions">
          <MasterDataTab kind="position" api={positionsApi} queryKey="positions" schema={positionSchema} label="Jabatan" />
        </TabsContent>
        <TabsContent value="system">
          <SystemInfo />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function SystemInfo() {
  const { data: refs } = useReferences()

  return (
    <div className="grid max-w-xl gap-6">
      <Card>
        <CardHeader title="Instansi" description="Diatur melalui berkas .env di server backend." />
        <CardBody>
          <dl className="divide-y divide-line text-sm">
            <Row label="Nama instansi" value={refs?.institution_name} />
            <Row label="Zona waktu" value={refs?.timezone} />
          </dl>
        </CardBody>
      </Card>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd>{value ?? '—'}</dd>
    </div>
  )
}
