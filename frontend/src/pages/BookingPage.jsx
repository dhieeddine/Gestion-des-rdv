import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { format, addDays, parseISO, startOfWeek, endOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import api from '../services/api'

export default function BookingPage() {
  const { id: doctorId } = useParams()
  const navigate = useNavigate()
  
  const [doctor, setDoctor] = useState(null)
  const [slots, setSlots] = useState([])
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [reason, setReason] = useState('')
  const [currentWeek, setCurrentWeek] = useState(new Date())
  const [loading, setLoading] = useState(true)
  const [booking, setBooking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchDoctor()
  }, [doctorId])

  useEffect(() => {
    if (doctor) {
      fetchSlots()
    }
  }, [doctor, currentWeek])

  const fetchDoctor = async () => {
    try {
      const response = await api.get(`/doctors/${doctorId}`)
      setDoctor(response.data)
    } catch (error) {
      console.error('Failed to fetch doctor:', error)
      setError('Médecin non trouvé')
    }
  }

  const fetchSlots = async () => {
    setLoading(true)
    try {
      const startDate = format(startOfWeek(currentWeek, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      const endDate = format(endOfWeek(currentWeek, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      
      const response = await api.get(`/doctors/${doctorId}/slots`, {
        params: { startDate, endDate }
      })
      setSlots(response.data.slots || [])
    } catch (error) {
      console.error('Failed to fetch slots:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleBook = async () => {
    if (!selectedSlot) return

    setBooking(true)
    setError('')

    try {
      await api.post('/appointments', {
        doctorId,
        scheduledAt: selectedSlot.datetime,
        reason
      })

      navigate('/appointments', { 
        state: { success: 'Rendez-vous réservé avec succès!' }
      })
    } catch (error) {
      setError(error.response?.data?.message || error.response?.data?.error || 'Erreur lors de la réservation')
    } finally {
      setBooking(false)
    }
  }

  const goToPreviousWeek = () => {
    setCurrentWeek(addDays(currentWeek, -7))
    setSelectedSlot(null)
  }

  const goToNextWeek = () => {
    setCurrentWeek(addDays(currentWeek, 7))
    setSelectedSlot(null)
  }

  // Group slots by date
  const slotsByDate = slots.reduce((acc, slot) => {
    if (!acc[slot.date]) acc[slot.date] = []
    acc[slot.date].push(slot)
    return acc
  }, {})

  // Generate week days
  const weekDays = [...Array(7)].map((_, i) => {
    const date = addDays(startOfWeek(currentWeek, { weekStartsOn: 1 }), i)
    return {
      date: format(date, 'yyyy-MM-dd'),
      dayName: format(date, 'EEEE', { locale: fr }),
      dayNumber: format(date, 'd'),
      month: format(date, 'MMM', { locale: fr })
    }
  })

  if (error && !doctor) {
    return (
      <div className="card p-12 text-center">
        <p className="text-red-600">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Doctor Info */}
      {doctor && (
        <div className="card p-6">
          <div className="flex items-center space-x-6">
            <div className="w-20 h-20 bg-primary-100 rounded-full flex items-center justify-center">
              <span className="text-3xl font-bold text-primary-600">
                {doctor.firstName[0]}{doctor.lastName[0]}
              </span>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{doctor.fullName}</h1>
              <p className="text-primary-600">{doctor.specialty}</p>
              <p className="text-gray-500 mt-1">
                Consultation: {doctor.consultationDuration} min • {doctor.consultationFee}€
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Week Navigation */}
      <div className="card p-4">
        <div className="flex items-center justify-between">
          <button
            onClick={goToPreviousWeek}
            className="btn-secondary"
            disabled={loading}
          >
            ← Semaine précédente
          </button>
          <h2 className="text-lg font-semibold text-gray-900">
            Semaine du {format(startOfWeek(currentWeek, { weekStartsOn: 1 }), 'd MMMM yyyy', { locale: fr })}
          </h2>
          <button
            onClick={goToNextWeek}
            className="btn-secondary"
            disabled={loading}
          >
            Semaine suivante →
          </button>
        </div>
      </div>

      {/* Slots Grid */}
      <div className="card">
        <div className="p-6 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">Choisir un créneau</h2>
        </div>

        {loading ? (
          <div className="p-12 text-center text-gray-500">
            <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full mx-auto mb-4"></div>
            Chargement des disponibilités...
          </div>
        ) : (
          <div className="grid grid-cols-7 divide-x divide-gray-100">
            {weekDays.map((day) => (
              <div key={day.date} className="min-h-[300px]">
                {/* Day Header */}
                <div className="p-3 bg-gray-50 text-center border-b border-gray-100">
                  <p className="text-sm font-medium text-gray-500 capitalize">{day.dayName}</p>
                  <p className="text-lg font-bold text-gray-900">{day.dayNumber}</p>
                  <p className="text-xs text-gray-500 capitalize">{day.month}</p>
                </div>

                {/* Slots */}
                <div className="p-2 space-y-2">
                  {slotsByDate[day.date]?.length > 0 ? (
                    slotsByDate[day.date].map((slot, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSelectedSlot(slot)}
                        className={`w-full py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                          selectedSlot?.datetime === slot.datetime
                            ? 'bg-primary-600 text-white ring-2 ring-primary-300'
                            : 'slot-available'
                        }`}
                      >
                        {slot.startTime}
                      </button>
                    ))
                  ) : (
                    <p className="text-xs text-gray-400 text-center py-4">
                      Aucun créneau
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Booking Form */}
      {selectedSlot && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Confirmer le rendez-vous</h3>
          
          <div className="bg-primary-50 p-4 rounded-lg mb-6">
            <p className="text-primary-700">
              <strong>Date:</strong> {format(parseISO(selectedSlot.datetime), 'EEEE d MMMM yyyy', { locale: fr })}
              <br />
              <strong>Heure:</strong> {selectedSlot.startTime} - {selectedSlot.endTime}
            </p>
          </div>

          {error && (
            <div className="bg-red-50 text-red-600 p-4 rounded-lg mb-4">
              {error}
            </div>
          )}

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Motif de consultation (optionnel)
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input"
              rows={3}
              placeholder="Décrivez brièvement le motif de votre consultation..."
            />
          </div>

          <div className="flex space-x-4">
            <button
              onClick={() => setSelectedSlot(null)}
              className="btn-secondary flex-1"
            >
              Annuler
            </button>
            <button
              onClick={handleBook}
              disabled={booking}
              className="btn-primary flex-1"
            >
              {booking ? 'Réservation...' : 'Confirmer le RDV'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
