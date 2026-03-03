import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { format, parseISO, isPast } from 'date-fns'
import { fr } from 'date-fns/locale'
import api from '../services/api'

export default function AppointmentsPage() {
  const location = useLocation()
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [successMessage, setSuccessMessage] = useState(location.state?.success || '')
  const [cancellingId, setCancellingId] = useState(null)

  useEffect(() => {
    fetchAppointments()
  }, [filter])

  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [successMessage])

  const fetchAppointments = async () => {
    setLoading(true)
    try {
      const params = { limit: 50 }
      if (filter !== 'all') params.status = filter

      const response = await api.get('/appointments', { params })
      setAppointments(response.data.appointments || [])
    } catch (error) {
      console.error('Failed to fetch appointments:', error)
    } finally {
      setLoading(false)
    }
  }

  const cancelAppointment = async (id) => {
    if (!confirm('Êtes-vous sûr de vouloir annuler ce rendez-vous ?')) return

    setCancellingId(id)
    try {
      await api.delete(`/appointments/${id}`)
      setSuccessMessage('Rendez-vous annulé avec succès')
      fetchAppointments()
    } catch (error) {
      alert(error.response?.data?.message || 'Erreur lors de l\'annulation')
    } finally {
      setCancellingId(null)
    }
  }

  const getStatusBadge = (status) => {
    const styles = {
      pending: 'bg-yellow-100 text-yellow-800',
      confirmed: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      completed: 'bg-blue-100 text-blue-800',
      no_show: 'bg-gray-100 text-gray-800'
    }
    const labels = {
      pending: 'En attente',
      confirmed: 'Confirmé',
      cancelled: 'Annulé',
      completed: 'Terminé',
      no_show: 'Non présenté'
    }
    return (
      <span className={`px-3 py-1 rounded-full text-sm font-medium ${styles[status]}`}>
        {labels[status]}
      </span>
    )
  }

  const canCancel = (appointment) => {
    if (['cancelled', 'completed', 'no_show'].includes(appointment.status)) return false
    const scheduledDate = parseISO(appointment.scheduledAt)
    return !isPast(scheduledDate)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Mes Rendez-vous</h1>
          <p className="text-gray-500">Gérez vos consultations</p>
        </div>
      </div>

      {/* Success Message */}
      {successMessage && (
        <div className="bg-green-50 text-green-700 p-4 rounded-lg flex justify-between items-center">
          {successMessage}
          <button onClick={() => setSuccessMessage('')}>&times;</button>
        </div>
      )}

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-2">
          {[
            { value: 'all', label: 'Tous' },
            { value: 'pending', label: 'En attente' },
            { value: 'confirmed', label: 'Confirmés' },
            { value: 'completed', label: 'Terminés' },
            { value: 'cancelled', label: 'Annulés' }
          ].map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                filter === f.value
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Appointments List */}
      {loading ? (
        <div className="card p-12 text-center text-gray-500">
          <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full mx-auto mb-4"></div>
          Chargement...
        </div>
      ) : appointments.length === 0 ? (
        <div className="card p-12 text-center">
          <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <p className="text-gray-500 mb-4">Aucun rendez-vous trouvé</p>
          <a href="/doctors" className="btn-primary">
            Prendre un RDV
          </a>
        </div>
      ) : (
        <div className="space-y-4">
          {appointments.map((appointment) => (
            <div key={appointment.id} className="card p-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                {/* Doctor Info */}
                <div className="flex items-center space-x-4">
                  <div className="w-14 h-14 bg-primary-100 rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-xl font-bold text-primary-600">
                      {appointment.doctor?.firstName?.[0]}{appointment.doctor?.lastName?.[0]}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">{appointment.doctor?.fullName}</h3>
                    <p className="text-primary-600 text-sm">{appointment.doctor?.specialty}</p>
                    {appointment.reason && (
                      <p className="text-gray-500 text-sm mt-1">Motif: {appointment.reason}</p>
                    )}
                  </div>
                </div>

                {/* Date & Time */}
                <div className="text-left md:text-center">
                  <p className="font-medium text-gray-900">
                    {format(parseISO(appointment.scheduledAt), 'EEEE d MMMM yyyy', { locale: fr })}
                  </p>
                  <p className="text-gray-500">
                    {format(parseISO(appointment.scheduledAt), 'HH:mm')} • {appointment.duration} min
                  </p>
                </div>

                {/* Status & Actions */}
                <div className="flex items-center space-x-4">
                  {getStatusBadge(appointment.status)}
                  
                  {canCancel(appointment) && (
                    <button
                      onClick={() => cancelAppointment(appointment.id)}
                      disabled={cancellingId === appointment.id}
                      className="btn-danger text-sm"
                    >
                      {cancellingId === appointment.id ? 'Annulation...' : 'Annuler'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
