import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import './PatientDashboard.css'
import './DoctorDashboard.css'
import ThemeToggle from './ThemeToggle'

const weekdays = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 0, label: 'Sunday' },
]

function formatAppointmentDate(date) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatAppointmentTime(time) {
  const [hour, minute] = time.split(':').map(Number)
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function DoctorDashboard({ user, token, onLogout }) {
  const [appointments, setAppointments] = useState([])
  const [activeFilter, setActiveFilter] = useState('all')
  const [activeSection, setActiveSection] = useState('appointments')
  const [availabilityRules, setAvailabilityRules] = useState([])
  const [availabilityLoading, setAvailabilityLoading] = useState(true)
  const [availabilitySaving, setAvailabilitySaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token],
  )

  useEffect(() => {
    let active = true

    axios.get('/api/doctor/appointments', { headers: authHeaders })
      .then((response) => {
        if (active) setAppointments(response.data.appointments)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
            'Could not load your appointments. Check your connection and try again.',
          )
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

    axios.get('/api/doctor/availability', { headers: authHeaders })
      .then((response) => {
        if (active) setAvailabilityRules(response.data.rules)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
            'Could not load your availability. Check your connection and try again.',
          )
        }
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false)
      })

    return () => {
      active = false
    }
  }, [authHeaders])

  const refreshAppointments = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await axios.get('/api/doctor/appointments', {
        headers: authHeaders,
      })
      setAppointments(response.data.appointments)
      return true
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        'Could not load your appointments. Check your connection and try again.',
      )
      return false
    } finally {
      setLoading(false)
    }
  }

  const updateAppointment = async (appointmentId, status) => {
    setUpdatingId(appointmentId)
    setError('')
    setNotice('')
    try {
      const response = await axios.patch(
        `/api/doctor/appointments/${appointmentId}/status`,
        { status },
        { headers: authHeaders },
      )
      const refreshed = await refreshAppointments()
      setNotice(
        refreshed
          ? response.data.message
          : 'Status was saved, but the appointment list could not be refreshed.',
      )
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        'Could not update this appointment. Please try again.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  const updateAvailabilityRule = (index, field, value) => {
    setAvailabilityRules((rules) =>
      rules.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, [field]: value } : rule,
      ),
    )
  }

  const addAvailabilityRule = () => {
    setAvailabilityRules((rules) => [
      ...rules,
      {
        weekdays: [1, 2, 3, 4, 5],
        startTime: '09:00',
        endTime: '17:00',
        durationMinutes: 30,
      },
    ])
  }

  const saveAvailability = async (rules = availabilityRules) => {
    setAvailabilitySaving(true)
    setError('')
    setNotice('')
    try {
      const response = await axios.put(
        '/api/doctor/availability',
        { rules },
        { headers: authHeaders },
      )
      setAvailabilityRules(response.data.rules)
      setNotice(response.data.message)
      return true
    } catch (requestError) {
      const responseMessage = requestError.response?.data?.message
      const statusMessage = requestError.response
        ? `Availability save failed (HTTP ${requestError.response.status}).`
        : 'No response was received from the availability API. Check that the backend is running and reachable.'
      setError(
        responseMessage || statusMessage,
      )
      return false
    } finally {
      setAvailabilitySaving(false)
    }
  }

  const deleteAvailability = async () => {
    setAvailabilitySaving(true)
    setError('')
    setNotice('')
    try {
      const response = await axios.delete('/api/doctor/availability', {
        headers: authHeaders,
      })
      setAvailabilityRules([])
      setNotice(response.data.message)
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        (requestError.response
          ? `Availability delete failed (HTTP ${requestError.response.status}).`
          : 'No response was received from the availability API. Check that the backend is running and reachable.'),
      )
    } finally {
      setAvailabilitySaving(false)
    }
  }

  const pendingCount = appointments.filter(
    (appointment) => ['pending', 'upcoming'].includes(appointment.status),
  ).length
  const confirmedCount = appointments.filter(
    (appointment) => appointment.status === 'confirmed',
  ).length
  const completedCount = appointments.filter(
    (appointment) => appointment.status === 'completed',
  ).length

  const visibleAppointments = appointments.filter((appointment) => {
    if (activeFilter === 'pending') return ['pending', 'upcoming'].includes(appointment.status)
    if (activeFilter === 'confirmed') return appointment.status === 'confirmed'
    return true
  })

  const filters = [
    { id: 'all', label: 'All Appointments' },
    { id: 'pending', label: `Needs Review (${pendingCount})` },
    { id: 'confirmed', label: `Confirmed (${confirmedCount})` },
  ]

  return (
    <div className="patient-dashboard doctor-dashboard">
      <aside className="dashboard-sidebar">
        <a href="#doctor-dashboard" className="dashboard-logo">
          <span>✚</span> MediCare
        </a>

        <div className="dashboard-user">
          <div className="dashboard-user-avatar">👨‍⚕️</div>
          <strong>{user?.name || 'Doctor'}</strong>
          <span>{user?.specialty || 'Doctor Account'}</span>
        </div>

        <nav className="dashboard-menu" aria-label="Doctor dashboard">
          {filters.map((filter) => (
            <button
              key={filter.id}
              className={activeSection === 'appointments' && activeFilter === filter.id ? 'active' : ''}
              onClick={() => {
                setActiveSection('appointments')
                setActiveFilter(filter.id)
              }}
            >
              <span>{filter.id === 'all' ? '📋' : filter.id === 'pending' ? '🕒' : '✅'}</span>
              {filter.label}
            </button>
          ))}
          <button
            className={activeSection === 'availability' ? 'active' : ''}
            onClick={() => setActiveSection('availability')}
          >
            <span>🗓️</span>
            Manage Availability
          </button>
        </nav>

        <button className="dashboard-logout" onClick={onLogout}>
          ↪ Logout
        </button>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <span>MediCare / Doctor Portal</span>
          <div className="dashboard-topbar-actions">
            <ThemeToggle />
            <span>{user?.email}</span>
          </div>
        </header>

        <div className="dashboard-content">
          <div className="dashboard-heading">
            <div>
              <span className="dashboard-eyebrow">DOCTOR PORTAL</span>
              <h1>Welcome, {user?.name || 'Doctor'}!</h1>
              <p>Review and manage appointments assigned to your account.</p>
            </div>
            <button
              className="dashboard-secondary-btn doctor-refresh-btn"
              onClick={refreshAppointments}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          <div className="dashboard-stats">
            <div className="dashboard-stat-card">
              <span>🕒</span>
              <h2>{pendingCount}</h2>
              <p>Awaiting Review</p>
            </div>
            <div className="dashboard-stat-card">
              <span>✅</span>
              <h2>{confirmedCount}</h2>
              <p>Confirmed</p>
            </div>
            <div className="dashboard-stat-card">
              <span>🩺</span>
              <h2>{completedCount}</h2>
              <p>Completed</p>
            </div>
          </div>

          {activeSection === 'availability' ? (
            <section className="dashboard-panel doctor-availability">
              <div className="doctor-appointments-heading">
                <div>
                  <h2>Manage Availability</h2>
                  <p>Set the weekly days and times patients can book with you.</p>
                </div>
              </div>

              {error && <p className="dashboard-notice error" role="alert">{error}</p>}
              {notice && <p className="dashboard-notice success" role="status">{notice}</p>}
              {availabilityLoading ? (
                <p className="dashboard-loading" role="status">Loading your availability...</p>
              ) : availabilityRules.length === 0 ? (
                <p className="dashboard-empty">
                  No availability has been set. Add one or more weekly time ranges to accept bookings.
                </p>
              ) : (
                <div className="doctor-availability-list">
                  {availabilityRules.map((rule, index) => (
                    <fieldset className="doctor-availability-rule" key={rule._id || index}>
                      <legend>Weekly time range {index + 1}</legend>
                      <div className="availability-weekdays">
                        {weekdays.map((day) => (
                          <label key={day.value}>
                            <input
                              type="checkbox"
                              checked={rule.weekdays.includes(day.value)}
                              onChange={(event) => {
                                const nextDays = event.target.checked
                                  ? [...rule.weekdays, day.value]
                                  : rule.weekdays.filter((weekday) => weekday !== day.value)
                                updateAvailabilityRule(index, 'weekdays', nextDays)
                              }}
                            />
                            {day.label}
                          </label>
                        ))}
                      </div>
                      <div className="availability-time-fields">
                        <label>
                          Start time
                          <input
                            type="time"
                            value={rule.startTime}
                            onChange={(event) => updateAvailabilityRule(index, 'startTime', event.target.value)}
                            required
                          />
                        </label>
                        <label>
                          End time
                          <input
                            type="time"
                            value={rule.endTime}
                            onChange={(event) => updateAvailabilityRule(index, 'endTime', event.target.value)}
                            required
                          />
                        </label>
                        <label>
                          Appointment duration
                          <select
                            value={rule.durationMinutes}
                            onChange={(event) => updateAvailabilityRule(index, 'durationMinutes', Number(event.target.value))}
                          >
                            {[15, 30, 60].map((duration) => (
                              <option key={duration} value={duration}>{duration} minutes</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <button
                        type="button"
                        className="availability-remove-btn"
                        onClick={() => setAvailabilityRules((rules) => rules.filter((_, ruleIndex) => ruleIndex !== index))}
                      >
                        Remove time range
                      </button>
                    </fieldset>
                  ))}
                </div>
              )}

              <div className="availability-actions">
                <button
                  type="button"
                  className="dashboard-secondary-btn"
                  onClick={addAvailabilityRule}
                  disabled={availabilityLoading || availabilitySaving}
                >
                  + Add time range
                </button>
                <button
                  type="button"
                  className="dashboard-primary-btn"
                  onClick={() => saveAvailability()}
                  disabled={availabilityLoading || availabilitySaving}
                >
                  {availabilitySaving ? 'Saving...' : 'Save Availability'}
                </button>
                <button
                  type="button"
                  className="availability-remove-btn"
                  onClick={deleteAvailability}
                  disabled={availabilityLoading || availabilitySaving || availabilityRules.length === 0}
                >
                  Delete all availability
                </button>
              </div>
            </section>
          ) : (
          <section className="dashboard-panel doctor-appointments">
            <div className="doctor-appointments-heading">
              <div>
                <h2>Appointments</h2>
                <p>Patient details are visible only to the assigned doctor.</p>
              </div>
              <span className="doctor-appointments-count">
                {visibleAppointments.length}
              </span>
            </div>

            {error && (
              <div className="dashboard-notice error" role="alert">
                <p>{error}</p>
                <button onClick={refreshAppointments} disabled={loading}>
                  Try again
                </button>
              </div>
            )}
            {notice && (
              <p className="dashboard-notice success" role="status">{notice}</p>
            )}

            {loading ? (
              <p className="dashboard-loading" role="status">Loading appointments...</p>
            ) : visibleAppointments.length === 0 ? (
              <p className="dashboard-empty">
                {activeFilter === 'pending'
                  ? 'There are no appointments waiting for review.'
                  : activeFilter === 'confirmed'
                    ? 'There are no confirmed appointments to show.'
                    : 'No appointments have been assigned to your account yet.'}
              </p>
            ) : (
              <div className="doctor-appointment-list">
                {visibleAppointments.map((appointment) => (
                  <article className="doctor-appointment-card" key={appointment._id}>
                    <div className="doctor-appointment-details">
                      <div className="doctor-patient-avatar">👤</div>
                      <div>
                        <h3>{appointment.patient?.name || 'Patient'}</h3>
                        <p>{appointment.patient?.email || 'Patient account'}</p>
                      </div>
                    </div>
                    <div className="doctor-appointment-meta">
                      <span><strong>Date</strong>{formatAppointmentDate(appointment.date)}</span>
                      <span><strong>Time</strong>{formatAppointmentTime(appointment.time)}</span>
                      <span><strong>Specialty</strong>{appointment.specialty}</span>
                    </div>
                    <div className="doctor-appointment-actions">
                      <span className={`appointment-status status-${appointment.status}`}>
                        {['pending', 'upcoming'].includes(appointment.status) ? 'Awaiting review' : appointment.status}
                      </span>
                      {['pending', 'upcoming'].includes(appointment.status) && (
                        <>
                          <button
                            className="doctor-action-btn confirm"
                            onClick={() => updateAppointment(appointment._id, 'confirmed')}
                            disabled={updatingId === appointment._id}
                          >
                            {updatingId === appointment._id ? 'Saving...' : 'Confirm'}
                          </button>
                          <button
                            className="doctor-action-btn reject"
                            onClick={() => updateAppointment(appointment._id, 'rejected')}
                            disabled={updatingId === appointment._id}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {appointment.status === 'confirmed' && (
                        <button
                          className="doctor-action-btn complete"
                          onClick={() => updateAppointment(appointment._id, 'completed')}
                          disabled={updatingId === appointment._id}
                        >
                          {updatingId === appointment._id ? 'Saving...' : 'Complete'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          )}
        </div>
      </main>
    </div>
  )
}

export default DoctorDashboard
