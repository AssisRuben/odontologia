'use client'

import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'

export function SairAdmin() {
  const [saindo, setSaindo] = useState(false)
  async function sair() {
    setSaindo(true)
    try {
      await createClient().auth.signOut()
    } finally {
      window.location.href = '/login'
    }
  }
  return (
    <Button variant="ghost" size="sm" onClick={sair} disabled={saindo} className="text-white hover:bg-petroleo-medio hover:text-white">
      <LogOut className="w-4 h-4" />
      {saindo ? 'Saindo…' : 'Sair'}
    </Button>
  )
}
