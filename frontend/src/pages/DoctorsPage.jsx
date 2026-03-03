import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [selectedSpecialty, setSelectedSpecialty] = useState('')
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 })

  useEffect(() => {
    fetchSpecialties()
    fetchDoctors()
  }, [selectedSpecialty])

  const fetchSpecialties = async () => {
    try {
      const response = await api.get('/doctors/specialties')
      setSpecialties(response.data)
    } catch (error) {
      console.error('Failed to fetch specialties:', error)
    }
  }

  const fetchDoctors = async (page = 1) => {
    setLoading(true)
    try {
      const params = { page, limit: 12 }
      if (selectedSpecialty) params.specialty = selectedSpecialty
      
      const response = await api.get('/doctors', { params })
      setDoctors(response.data.doctors)
      setPagination(response.data.pagination)
    } catch (error) {
      console.error('Failed to fetch doctors:', error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nos Médecins</h1>
          <p className="text-gray-500">Trouvez le spécialiste qu'il vous faut</p>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-4 items-center">
          <label className="text-sm font-medium text-gray-700">Spécialité:</label>
          <select
            value={selectedSpecialty}
            onChange={(e) => setSelectedSpecialty(e.target.value)}
            className="input max-w-xs"
          >
            <option value="">Toutes les spécialités</option>
            {specialties.map((s) => (
              <option key={s.specialty} value={s.specialty}>
                {s.specialty} ({s.doctor_count})
              </option>
            ))}
          </select>
          {selectedSpecialty && (
            <button
              onClick={() => setSelectedSpecialty('')}
              className="text-primary-600 text-sm hover:underline"
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Doctors Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="card p-6 animate-pulse">
              <div className="flex items-center space-x-4">
                <div className="w-16 h-16 bg-gray-200 rounded-full"></div>
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2"></div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : doctors.length === 0 ? (
        <div className="card p-12 text-center">
          <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-gray-500">Aucun médecin trouvé</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {doctors.map((doctor) => (
            <div key={doctor.id} className="card hover:shadow-lg transition-shadow">
              <div className="p-6">
                <div className="flex items-center space-x-4 mb-4">
                  <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center">
                    <span className="text-2xl font-bold text-primary-600">
                      {doctor.firstName[0]}{doctor.lastName[0]}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">{doctor.fullName}</h3>
                    <p className="text-primary-600 text-sm">{doctor.specialty}</p>
                  </div>
                </div>
                
                {doctor.bio && (
                  <p className="text-gray-600 text-sm mb-4 line-clamp-2">{doctor.bio}</p>
                )}

                <div className="flex items-center justify-between text-sm text-gray-500 mb-4">
                  <span>Durée: {doctor.consultationDuration} min</span>
                  <span className="font-medium text-gray-900">{doctor.consultationFee}€</span>
                </div>

                <Link
                  to={`/doctors/${doctor.id}/book`}
                  className="btn-primary w-full text-center block"
                >
                  Prendre RDV
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex justify-center space-x-2">
          {[...Array(pagination.totalPages)].map((_, i) => (
            <button
              key={i}
              onClick={() => fetchDoctors(i + 1)}
              className={`px-4 py-2 rounded-lg ${
                pagination.page === i + 1
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
