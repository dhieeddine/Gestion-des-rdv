import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useAuthStore } from '../store/authStore'
import api from '../services/api'

export default function DashboardPage() {
  const { user } = useAuthStore()
  const [upcomingAppointments, setUpcomingAppointments] = useState([])
  const [stats, setStats] = useState({ upcoming: 0, completed: 0, cancelled: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchDashboardData()
  }, [])

  const fetchDashboardData = async () => {
    try {
      const today = new Date().toISOString()
      const response = await api.get('/appointments', {
        params: { startDate: today, limit: 5 }
      })
      
      const appointments = response.data.appointments || []
      setUpcomingAppointments(appointments.filter(a => a.status !== 'cancelled' && a.status !== 'completed'))
      
      // Calculate stats
      const upcoming = appointments.filter(a => ['pending', 'confirmed'].includes(a.status)).length
      const completed = appointments.filter(a => a.status === 'completed').length
      const cancelled = appointments.filter(a => a.status === 'cancelled').length
      setStats({ upcoming, completed, cancelled })
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error)
    } finally {
      setLoading(false)
    }
  }

  const getStatusBadge = (status) => {
    const styles = {
      pending: 'bg-yellow-100 text-yellow-800',
      confirmed: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      completed: 'bg-blue-100 text-blue-800'
    }
    const labels = {
      pending: 'En attente',
      confirmed: 'Confirmé',
      cancelled: 'Annulé',
      completed: 'Terminé'
    }
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status]}`}>
        {labels[status]}
      </span>
    )
  }

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="card p-6 bg-gradient-to-r from-primary-600 to-primary-700 text-white">
        <h1 className="text-2xl font-bold">
          Bonjour, {user?.firstName} ! 👋
        </h1>
        <p className="mt-2 text-primary-100">
          Bienvenue sur votre espace MediCare+
        </p>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link to="/doctors" className="card p-6 hover:shadow-lg transition-shadow">
          <div className="flex items-center space-x-4">
            <div className="bg-primary-100 p-3 rounded-lg">
              <svg className="w-6 h-6 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Trouver un médecin</h3>
              <p className="text-sm text-gray-500">Rechercher par spécialité</p>
            </div>
          </div>
        </Link>

        <Link to="/appointments" className="card p-6 hover:shadow-lg transition-shadow">
          <div className="flex items-center space-x-4">
            <div className="bg-green-100 p-3 rounded-lg">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Mes rendez-vous</h3>
              <p className="text-sm text-gray-500">Gérer vos RDV</p>
            </div>
          </div>
        </Link>

        <div className="card p-6">
          <div className="flex items-center space-x-4">
            <div className="bg-purple-100 p-3 rounded-lg">
              <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Statistiques</h3>
              <p className="text-sm text-gray-500">{stats.upcoming} RDV à venir</p>
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Appointments */}
      <div className="card">
        <div className="p-6 border-b border-gray-100">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-gray-900">Prochains rendez-vous</h2>
            <Link to="/appointments" className="text-primary-600 text-sm hover:underline">
              Voir tout →
            </Link>
          </div>
        </div>
        
        {loading ? (
          <div className="p-6 text-center text-gray-500">Chargement...</div>
        ) : upcomingAppointments.length === 0 ? (
          <div className="p-6 text-center text-gray-500">
            <p>Aucun rendez-vous à venir</p>
            <Link to="/doctors" className="btn-primary inline-block mt-4">
              Prendre un RDV
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {upcomingAppointments.map((appointment) => (
              <div key={appointment.id} className="p-6 flex justify-between items-center">
                <div className="flex items-center space-x-4">
                  <div className="bg-gray-100 p-3 rounded-full">
                    <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-medium text-gray-900">{appointment.doctor?.fullName}</p>
                    <p className="text-sm text-gray-500">{appointment.doctor?.specialty}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-medium text-gray-900">
                    {format(parseISO(appointment.scheduledAt), 'EEEE d MMMM', { locale: fr })}
                  </p>
                  <p className="text-sm text-gray-500">
                    {format(parseISO(appointment.scheduledAt), 'HH:mm')}
                  </p>
                </div>
                <div>
                  {getStatusBadge(appointment.status)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
