import { useCallback, useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import './PatientDashboard.css'
import ThemeToggle from './ThemeToggle'

function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatTime(time) {
  const [hour, minute] = time.split(':').map(Number)
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function isFutureAppointment(appointment) {
  const [year, month, day] = appointment.date.split('-').map(Number)
  const [hour, minute] = appointment.time.split(':').map(Number)
  return new Date(year, month - 1, day, hour, minute) > new Date()
}

function PatientDashboard({ user, token, onLogout }) {
  const [activeTab, setActiveTab] = useState('overview')
  const [appointments, setAppointments] = useState([])
  const [doctors, setDoctors] = useState([])
  const [availableDates, setAvailableDates] = useState([])
  const [doctorsLoading, setDoctorsLoading] = useState(true)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [booking, setBooking] = useState(false)
  const [cancellingId, setCancellingId] = useState(null)
  const [notice, setNotice] = useState(null)
  const [selectedDoctor, setSelectedDoctor] = useState('')
  const [selectedSpecialty, setSelectedSpecialty] = useState('')
  const [doctorSearch, setDoctorSearch] = useState('')
  const [specialtyFilter, setSpecialtyFilter] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedTime, setSelectedTime] = useState('')

  const menuItems = [
    { id: 'overview', icon: '📊', label: 'Overview' },
    { id: 'book', icon: '📅', label: 'Book Appointment' },
    { id: 'upcoming', icon: '🗓️', label: 'Upcoming Appointments' },
    { id: 'history', icon: '📋', label: 'Appointment History' },
    { id: 'profile', icon: '👤', label: 'My Profile' },
  ]

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token],
  )

  const loadAppointments = useCallback(async () => {
    setLoading(true)
    try {
      const response = await axios.get('/api/appointments', {
        headers: authHeaders,
      })
      setAppointments(response.data.appointments)
      return true
    } catch (error) {
      setNotice({
        type: 'error',
        text:
          error.response?.data?.message ||
          'Could not load appointments. Check your connection and try again.',
      })
      return false
    } finally {
      setLoading(false)
    }
  }, [authHeaders])

  useEffect(() => {
    let active = true

    axios
      .get('/api/appointments', { headers: authHeaders })
      .then((response) => {
        if (active) setAppointments(response.data.appointments)
      })
      .catch((error) => {
        if (active) {
          setNotice({
            type: 'error',
            text:
              error.response?.data?.message ||
              'Could not load appointments. Check your connection and try again.',
          })
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [authHeaders])

  useEffect(() => {
    let active = true

    axios.get('/api/doctors')
      .then((response) => {
        if (active) setDoctors(response.data.doctors)
      })
      .catch((error) => {
        if (active) {
          setNotice({
            type: 'error',
            text:
              error.response?.data?.message ||
              'Could not load available doctors. Please try again.',
          })
        }
      })
      .finally(() => {
        if (active) setDoctorsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedDoctor) return undefined

    let active = true

    axios.get(`/api/doctors/${selectedDoctor}/availability`, { headers: authHeaders })
      .then((response) => {
        if (active) setAvailableDates(response.data.dates)
      })
      .catch((error) => {
        if (active) {
          setNotice({
            type: 'error',
            text:
              error.response?.data?.message ||
              'Could not load this doctor’s available slots. Please try again.',
          })
        }
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false)
      })

    return () => {
      active = false
    }
  }, [selectedDoctor, authHeaders])

  const selectedDateAvailability = availableDates.find(
    (item) => item.date === selectedDate,
  )
  const doctorSpecialties = Array.from(
    new Set(doctors.map((doctor) => doctor.specialty?.trim()).filter(Boolean)),
  ).sort((left, right) => left.localeCompare(right))
  const visibleDoctors = doctors.filter((doctor) => {
    const nameAndSpecialty = `${doctor.name} ${doctor.specialty || ''}`.toLowerCase()
    return nameAndSpecialty.includes(doctorSearch.trim().toLowerCase()) &&
      (!specialtyFilter || doctor.specialty === specialtyFilter)
  })

  const clearDoctorSelection = () => {
    setSelectedDoctor('')
    setSelectedSpecialty('')
    setAvailableDates([])
    setSelectedDate('')
    setSelectedTime('')
    setAvailabilityLoading(false)
  }

  const upcomingAppointments = appointments.filter(
    (appointment) =>
      ['pending', 'upcoming', 'confirmed'].includes(appointment.status) &&
      isFutureAppointment(appointment),
  )
  const historyAppointments = appointments.filter(
    (appointment) =>
      ['completed', 'cancelled', 'rejected'].includes(appointment.status),
  )

  const handleBooking = async (event) => {
    event.preventDefault()
    setNotice(null)
    setBooking(true)
    const formElement = event.currentTarget
    const form = new FormData(formElement)

    try {
      const response = await axios.post(
        '/api/appointments',
        {
          doctorId: form.get('doctorId'),
          specialty: form.get('specialty'),
          date: form.get('date'),
          time: form.get('time'),
        },
        { headers: authHeaders },
      )
      formElement.reset()
      setSelectedDoctor('')
      setSelectedSpecialty('')
      setSelectedDate('')
      setSelectedTime('')
      const refreshed = await loadAppointments()
      setNotice({
        type: refreshed ? 'success' : 'error',
        text: refreshed
          ? response.data.message
          : 'Appointment was saved, but the list could not be refreshed.',
      })
      setActiveTab('upcoming')
    } catch (error) {
      setNotice({
        type: 'error',
        text:
          error.response?.data?.message ||
          'Could not book the appointment. Please try again.',
      })
    } finally {
      setBooking(false)
    }
  }

  const handleCancellation = async (appointmentId) => {
    setNotice(null)
    setCancellingId(appointmentId)
    try {
      const response = await axios.delete(
        `/api/appointments/${appointmentId}`,
        { headers: authHeaders },
      )
      const refreshed = await loadAppointments()
      setNotice({
        type: refreshed ? 'success' : 'error',
        text: refreshed
          ? response.data.message
          : 'Appointment was cancelled, but the list could not be refreshed.',
      })
    } catch (error) {
      setNotice({
        type: 'error',
        text:
          error.response?.data?.message ||
          'Could not cancel the appointment. Please try again.',
      })
    } finally {
      setCancellingId(null)
    }
  }

  const renderAppointment = (appointment, canCancel = false) => (
    <div className="appointment-row" key={appointment._id}>
      <div>
        <strong>{appointment.doctor}</strong>
        <p>{appointment.specialty}</p>
        <small>
          {formatDate(appointment.date)} at {formatTime(appointment.time)}
        </small>
      </div>
      {canCancel ? (
        <button
          className="cancel-appointment-btn"
          onClick={() => handleCancellation(appointment._id)}
          disabled={cancellingId === appointment._id}
        >
          {cancellingId === appointment._id ? 'Cancelling...' : 'Cancel'}
        </button>
      ) : (
        <span className={`appointment-status status-${appointment.status}`}>
          {appointment.status}
        </span>
      )}
    </div>
  )

  const renderContent = () => {
    switch (activeTab) {
      case 'overview':
        return (
          <>
            <div className="dashboard-heading">
              <div>
                <span className="dashboard-eyebrow">PATIENT PORTAL</span>
                <h1>Welcome, {user?.name || 'Patient'}! 👋</h1>
                <p>Manage your healthcare appointments in one place.</p>
              </div>
            </div>

            <div className="dashboard-stats">
              <div className="dashboard-stat-card">
                <span>📅</span>
                <h2>{upcomingAppointments.length}</h2>
                <p>Upcoming Appointments</p>
              </div>
              <div className="dashboard-stat-card">
                <span>✅</span>
                <h2>
                  {appointments.filter((item) => item.status === 'completed').length}
                </h2>
                <p>Completed Appointments</p>
              </div>
              <div className="dashboard-stat-card">
                <span>🩺</span>
                <h2>{appointments.length}</h2>
                <p>Total Bookings</p>
              </div>
            </div>

            <div className="dashboard-panel">
              <h2>Quick Actions</h2>
              <p>What would you like to do today?</p>
              <button
                className="dashboard-primary-btn"
                onClick={() => setActiveTab('book')}
              >
                + Book an Appointment
              </button>
              <button
                className="dashboard-secondary-btn"
                onClick={() => setActiveTab('profile')}
              >
                View My Profile
              </button>
            </div>

            <div className="dashboard-panel">
              <h2>Recent Appointments</h2>
              {loading ? (
                <p className="dashboard-loading" role="status">Loading appointments...</p>
              ) : appointments.length === 0 ? (
                <p className="dashboard-empty">
                  You haven't booked any appointments yet.
                </p>
              ) : (
                appointments.slice(0, 5).map((appointment) =>
                  renderAppointment(appointment),
                )
              )}
            </div>
          </>
        )

      case 'book':
        return (
          <div className="dashboard-panel">
            <h1>Book an Appointment</h1>
            <p>Choose your preferred doctor and appointment date.</p>
            {doctors.length > 0 && (
              <div className="doctor-directory-filters">
                <label>
                  Search doctors
                  <input
                    type="search"
                    value={doctorSearch}
                    onChange={(event) => {
                      setDoctorSearch(event.target.value)
                      clearDoctorSelection()
                    }}
                    placeholder="Search by doctor name or specialty"
                    aria-label="Search registered doctors by name or specialty"
                  />
                </label>
                <label>
                  Filter by specialty
                  <select
                    value={specialtyFilter}
                    onChange={(event) => {
                      setSpecialtyFilter(event.target.value)
                      clearDoctorSelection()
                    }}
                    aria-label="Filter registered doctors by specialty"
                  >
                    <option value="">All specialties</option>
                    {doctorSpecialties.map((specialty) => (
                      <option key={specialty} value={specialty}>{specialty}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <form className="booking-form" onSubmit={handleBooking}>
              <label>
                Select Doctor
                <select
                  name="doctorId"
                  value={selectedDoctor}
                  onChange={(event) => {
                    const doctor = doctors.find((item) => item.id === event.target.value)
                    setSelectedDoctor(event.target.value)
                    setSelectedSpecialty(doctor?.specialty || '')
                    setAvailableDates([])
                    setSelectedDate('')
                    setSelectedTime('')
                    setAvailabilityLoading(Boolean(event.target.value))
                    setNotice(null)
                  }}
                  required
                  disabled={doctorsLoading || doctors.length === 0}
                >
                  <option value="">
                    {doctorsLoading ? 'Loading doctors...' : 'Choose a doctor'}
                  </option>
                  {visibleDoctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name} — {doctor.specialty || 'Specialty not listed'}
                    </option>
                  ))}
                </select>
                {!doctorsLoading && doctors.length > 0 && visibleDoctors.length === 0 && (
                  <small className="doctor-filter-empty">
                    No registered doctors match this search or specialty.
                  </small>
                )}
                {!doctorsLoading && doctors.length === 0 && (
                  <small className="doctor-filter-empty">
                    No registered doctors are currently available.
                  </small>
                )}
              </label>

              <label>
                Select Specialty
                <input
                  type="text"
                  value={selectedSpecialty}
                  placeholder="Shown from the doctor’s profile"
                  readOnly
                  required
                />
                <input type="hidden" name="specialty" value={selectedSpecialty} />
              </label>

              <label>
                Appointment Date
                <select
                  name="date"
                  value={selectedDate}
                  onChange={(event) => {
                    setSelectedDate(event.target.value)
                    setSelectedTime('')
                  }}
                  required
                  disabled={!selectedDoctor || availabilityLoading || availableDates.length === 0}
                >
                  <option value="">
                    {availabilityLoading ? 'Loading dates...' : 'Choose an available date'}
                  </option>
                  {availableDates.map(({ date }) => (
                    <option key={date} value={date}>{formatDate(date)}</option>
                  ))}
                </select>
              </label>

              <label>
                Appointment Time
                <select
                  name="time"
                  value={selectedTime}
                  onChange={(event) => setSelectedTime(event.target.value)}
                  required
                  disabled={!selectedDateAvailability}
                >
                  <option value="">Choose an available time</option>
                  {selectedDateAvailability?.slots.map((slot) => (
                    <option key={slot.time} value={slot.time}>
                      {formatTime(slot.time)} ({slot.durationMinutes} min)
                    </option>
                  ))}
                </select>
              </label>

              <button
                className="dashboard-primary-btn"
                type="submit"
                disabled={
                  booking ||
                  loading ||
                  doctorsLoading ||
                  doctors.length === 0 ||
                  availabilityLoading ||
                  !selectedSpecialty ||
                  !selectedDateAvailability ||
                  !selectedTime
                }
              >
                {doctorsLoading
                  ? 'Loading doctors...'
                  : loading
                    ? 'Loading appointments...'
                    : booking
                      ? 'Booking...'
                      : 'Confirm Appointment'}
              </button>
            </form>

            <p className="dashboard-note">
              Your appointment is saved to your patient account and assigned to
              the selected doctor. Select a future date and available time.
              {doctors.length === 0 && !doctorsLoading
                ? ' No registered doctors are currently available for booking.'
                : ''}
              {selectedDoctor && !availabilityLoading && availableDates.length === 0
                ? ' This doctor has not published any bookable availability in the next 90 days.'
                : ''}
            </p>
          </div>
        )

      case 'upcoming':
        return (
          <div className="dashboard-panel">
            <h1>Upcoming Appointments</h1>
            {loading ? (
              <p className="dashboard-loading" role="status">Loading appointments...</p>
            ) : upcomingAppointments.length === 0 ? (
              <p className="dashboard-empty">
                No upcoming appointments. Book your first appointment!
              </p>
            ) : (
              upcomingAppointments.map((appointment) =>
                renderAppointment(appointment, true),
              )
            )}
          </div>
        )

      case 'history':
        return (
          <div className="dashboard-panel">
            <h1>Appointment History</h1>
            {loading ? (
              <p className="dashboard-loading" role="status">Loading appointments...</p>
            ) : historyAppointments.length === 0 ? (
              <p className="dashboard-empty">
                Your completed and cancelled appointments will appear here.
              </p>
            ) : (
              historyAppointments.map((appointment) =>
                renderAppointment(appointment),
              )
            )}
          </div>
        )

      case 'profile':
        return (
          <div className="dashboard-panel profile-panel">
            <h1>My Profile</h1>
            <div className="profile-avatar">👤</div>
            <div className="profile-detail">
              <span>Full Name</span>
              <strong>{user?.name || 'Not available'}</strong>
            </div>
            <div className="profile-detail">
              <span>Email Address</span>
              <strong>{user?.email || 'Not available'}</strong>
            </div>
            <div className="profile-detail">
              <span>Account Type</span>
              <strong>{user?.role || 'Patient'}</strong>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  return (
    <div className="patient-dashboard">
      <aside className="dashboard-sidebar">
        <a href="#dashboard" className="dashboard-logo">
          <span>✚</span> MediCare
        </a>

        <div className="dashboard-user">
          <div className="dashboard-user-avatar">👤</div>
          <strong>{user?.name || 'Patient'}</strong>
          <span>Patient Account</span>
        </div>

        <nav className="dashboard-menu">
          {menuItems.map((item) => (
            <button
              key={item.id}
              className={activeTab === item.id ? 'active' : ''}
              onClick={() => setActiveTab(item.id)}
            >
              <span>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <button className="dashboard-logout" onClick={onLogout}>
          ↪ Logout
        </button>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <span>MediCare / Patient Portal</span>
          <div className="dashboard-topbar-actions">
            <ThemeToggle />
            <span>{user?.email}</span>
          </div>
        </header>

        <div className="dashboard-content">
          {notice && (
            <p className={`dashboard-notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
              {notice.text}
            </p>
          )}
          {renderContent()}
        </div>
      </main>
    </div>
  )
}

export default PatientDashboard
