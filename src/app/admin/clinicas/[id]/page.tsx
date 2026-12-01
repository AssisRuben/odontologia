import { FichaClinica } from '@/components/admin/FichaClinica'

export default async function AdminClinicaPage({ params }: PageProps<'/admin/clinicas/[id]'>) {
  const { id } = await params
  return <FichaClinica id={id} />
}
