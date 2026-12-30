'use client'

import { useState, useEffect } from 'react'

type ToastProps = {
  message: string
  duration?: number
  onDone?: () => void
  tone?: 'success' | 'error'
}

export function Toast({ message, duration = 2500, onDone, tone = 'success' }: ToastProps) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false)
      setTimeout(() => onDone?.(), 300) // tunggu animasi fade selesai
    }, duration)

    return () => clearTimeout(timer)
  }, [duration, onDone])

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999]
        flex items-center gap-3 px-5 py-3 rounded-xl shadow-xl
        w-max max-w-[92vw] text-white text-sm font-semibold
        transition-all duration-300
        ${tone === 'error' ? 'bg-red-600' : 'bg-green-600'}
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}
    >
      <span className='text-lg' aria-hidden='true'>{tone === 'error' ? '!' : '✓'}</span>
      {message}
    </div>
  )
}
