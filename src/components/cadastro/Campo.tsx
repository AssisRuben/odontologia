import type { InputHTMLAttributes } from 'react'

const CLASSE_INPUT =
  'w-full h-10 px-3 rounded-lg border border-linha text-sm text-tinta placeholder:text-tinta-4 focus:outline-none focus:ring-2 focus:ring-petroleo focus:border-transparent'

export function Campo({ rotulo, ...props }: { rotulo: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-tinta mb-1">{rotulo}</span>
      <input {...props} className={CLASSE_INPUT} />
    </label>
  )
}
