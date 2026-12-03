'use client'

import { ModalEditarPaciente } from './ModalEditarPaciente'
import type { Patient } from '@/types'

/**
 * Cadastro completo de paciente (tela de Pacientes e link da Nova consulta): a mesma
 * janela de Editar paciente, com os mesmos campos. Devolve o paciente criado.
 */
export function FormCadastroPaciente({ clinicId, inicial, onClose, onSaved }: {
  clinicId: string
  inicial?: { name?: string; phone?: string }
  onClose: () => void
  onSaved: (p: Patient) => void
}) {
  return <ModalEditarPaciente open patient={null} clinicId={clinicId} inicial={inicial} onClose={onClose} onSaved={onSaved} />
}
