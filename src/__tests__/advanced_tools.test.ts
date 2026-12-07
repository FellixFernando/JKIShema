import { processRSVPWebhook, exportParticipantsToCSV, importParticipantsFromCSV } from '@/services/advanced.service'
import { db } from '@/lib/db'
import { cancelParticipant } from '@/services/dashboard.service'

jest.mock('@/lib/db', () => {
  const mockDb: any = {
    participant: {
      findFirst: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
      count: jest.fn(),
    },
    whatsAppDelivery: {
      createMany: jest.fn(),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn((callback) => callback(mockDb)),
  }
  return { db: mockDb }
})

jest.mock('@/services/dashboard.service', () => ({
  cancelParticipant: jest.fn(),
}))

describe('Advanced Admin Tools & RSVP Webhook', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(cancelParticipant as jest.Mock).mockResolvedValue({ id: 'p1', status: 'CANCELLED' })
    ;(db.participant.findMany as jest.Mock).mockImplementation(async ({ where }) => {
      if (where?.qr_token?.in) {
        return where.qr_token.in.map((qr_token: string, index: number) => ({
          id: `p${index + 1}`,
          qr_token,
          full_name: index === 0 ? 'Budi Santoso' : 'Dewi Lestari',
          whatsapp_number: index === 0 ? '628123456789' : '628129999888',
        }))
      }
      return []
    })
  })

  it('should cancel the named participant if RSVP reply is "Tidak Hadir"', async () => {
    const mockParticipant = {
      id: 'p1',
      full_name: 'Dewi Lestari',
      whatsapp_number: '08123456789',
      status: 'REGISTERED',
    };

    (db.participant.findMany as jest.Mock).mockResolvedValue([mockParticipant])

    const result = await processRSVPWebhook('08123456789', 'Maaf saya tidak hadir, Dewi Lestari')

    expect(result.action).toBe('CANCELLED')
    expect(cancelParticipant).toHaveBeenCalledWith('p1')
  })

  it('should keep participant status if RSVP reply is "Hadir"', async () => {
    const mockParticipant = {
      id: 'p1',
      full_name: 'Dewi Lestari',
      whatsapp_number: '08123456789',
      status: 'REGISTERED',
    };

    (db.participant.findMany as jest.Mock).mockResolvedValue([mockParticipant])

    const result = await processRSVPWebhook('08123456789', 'Saya akan Hadir')

    expect(result.action).toBe('CONFIRMED')
    expect(cancelParticipant).not.toHaveBeenCalled()
  })

  it('should export participant array into valid CSV string', () => {
    const mockData = [
      {
        id: 'p1',
        full_name: 'Budi Santoso',
        whatsapp_number: '08123456789',
        church_status: 'BERGEREJA',
        church_branch: 'Pusat',
        is_child: false,
        qr_token: 'qr123',
        status: 'REGISTERED',
        registration_type: 'ONLINE',
        created_at: new Date('2026-12-01T10:00:00Z'),
      },
    ]

    const csv = exportParticipantsToCSV(mockData as any)

    expect(csv).toContain('Nama Lengkap,Nomor WhatsApp')
    expect(csv).toContain('"Budi Santoso","08123456789"')
  })

  it('should import valid CSV participants successfully', async () => {
    ;(db.participant.count as jest.Mock).mockResolvedValue(100)

    const csv = `Nama Lengkap,Nomor WhatsApp,Status Bergereja,Cabang,Anak
Budi Santoso,08123456789,BERGEREJA,Pusat,Tidak
Dewi Lestari,08129999888,TIDAK_BERGEREJA,,Tidak`

    const result = await importParticipantsFromCSV(csv)
    expect(result.importedCount).toBe(2)
    expect(result.skippedCount).toBe(0)
    expect(db.participant.createMany).toHaveBeenCalledTimes(1)
    expect((db.participant.createMany as jest.Mock).mock.calls[0][0].data).toHaveLength(2)
    expect(db.whatsAppDelivery.createMany).toHaveBeenCalledTimes(1)
  })

  it('should skip duplicate rows in CSV import', async () => {
    ;(db.participant.findMany as jest.Mock).mockResolvedValueOnce([{
      id: 'p-existing',
      full_name: 'Budi Santoso',
      whatsapp_number: '628123456789',
    }])
    ;(db.participant.count as jest.Mock).mockResolvedValue(100)

    const csv = `Nama Lengkap,Nomor WhatsApp,Status Bergereja,Cabang,Anak
Budi Santoso,08123456789,BERGEREJA,Pusat,Tidak`

    const result = await importParticipantsFromCSV(csv)
    expect(result.importedCount).toBe(0)
    expect(result.skippedCount).toBe(1)
    expect(db.participant.createMany).not.toHaveBeenCalled()
  })
})
