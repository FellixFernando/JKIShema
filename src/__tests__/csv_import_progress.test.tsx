import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AdminDashboardPage from '@/app/admin/page'

jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { role: 'ADMIN' } } }),
  signOut: jest.fn(),
}))

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}))

const csv = 'Nama Lengkap,Nomor WhatsApp\nPeserta Satu,081234567890\nPeserta Dua,081234567891'
const dashboardStats = {
  totalCapacity: 450,
  maxOnlineQuota: 450,
  totalRegistered: 0,
  onlineCount: 0,
  onSiteCount: 0,
  checkedInCount: 0,
  cancelledCount: 0,
  waitlistCount: 0,
  isRegistrationOpen: true,
  remainingOnlineQuota: 450,
}

function selectCsvFile() {
  const file = new File([csv], 'participants.csv', { type: 'text/csv' })
  Object.defineProperty(file, 'text', { value: async () => csv })
  fireEvent.change(screen.getByLabelText('Pilih file CSV untuk diimpor'), {
    target: { files: [file] },
  })
}

describe('CSV import progress', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url === '/api/admin/import') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ importedCount: 1, skippedCount: 1 }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => String(url).startsWith('/api/admin/participants') ? [] : dashboardStats })
    }) as jest.Mock
  })

  it('shows total rows while processing and exact counts when complete', async () => {
    let finishImport!: (response: any) => void
    ;(global.fetch as jest.Mock).mockImplementation((url: string) => {
      if (url === '/api/admin/import') {
        return new Promise((resolve) => { finishImport = resolve })
      }
      return Promise.resolve({ ok: true, json: async () => String(url).startsWith('/api/admin/participants') ? [] : dashboardStats })
    })
    render(<AdminDashboardPage />)
    selectCsvFile()

    expect(await screen.findByText('Memvalidasi dan mengimpor 2 baris...')).toBeInTheDocument()
    expect(screen.getByText('2 tersisa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '⏳ Mengimpor...' })).toBeDisabled()

    await act(async () => {
      finishImport({ ok: true, json: async () => ({ importedCount: 1, skippedCount: 1 }) })
    })
    expect((global.fetch as jest.Mock).mock.calls.map(([url]) => url)).toContain('/api/admin/import')
    expect(await screen.findByText('✓ Import selesai — tidak ada baris yang tersisa.')).toBeInTheDocument()
    expect(screen.getByText('Berhasil diimpor')).toBeInTheDocument()
    expect(screen.getByText('Dilewati')).toBeInTheDocument()
    expect(screen.getByText('Antrean WhatsApp')).toBeInTheDocument()
  })

  it('shows an error in the progress panel without a false success summary', async () => {
    ;(global.fetch as jest.Mock).mockImplementation((url: string) => {
      if (url === '/api/admin/import') {
        return Promise.resolve({ ok: false, json: async () => ({ error: 'Kapasitas penuh.' }) })
      }
      return Promise.resolve({ ok: true, json: async () => String(url).startsWith('/api/admin/participants') ? [] : dashboardStats })
    })
    render(<AdminDashboardPage />)
    selectCsvFile()

    expect(await screen.findByRole('alert')).toHaveTextContent('Import gagal')
    expect(screen.getByText('Kapasitas penuh.')).toBeInTheDocument()
    expect(screen.queryByText('Import selesai — tidak ada baris yang tersisa.')).not.toBeInTheDocument()
  })

  it('refreshes participant data after a successful import', async () => {
    render(<AdminDashboardPage />)
    selectCsvFile()

    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/admin/import', expect.objectContaining({ method: 'POST' })))
    expect((global.fetch as jest.Mock).mock.calls.map(([url]) => url)).toContain('/api/admin/import')
    expect(await screen.findByText('✓ Import selesai — tidak ada baris yang tersisa.')).toBeInTheDocument()
    expect((global.fetch as jest.Mock).mock.calls.filter(([url]) => String(url).includes('/api/admin/participants')).length).toBeGreaterThanOrEqual(2)
  })
})
