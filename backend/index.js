require('dotenv').config()

const crypto = require('node:crypto')
const cors = require('cors')
const express = require('express')
const mongoose = require('mongoose')
const Appointment = require('./models/appointment')
const Availability = require('./models/availability')
const User = require('./models/user')

const app = express()
const PORT = Number(process.env.PORT) || 5000
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const sessions = new Map()

const activeAppointmentStatuses = ['pending', 'upcoming', 'confirmed']
const allowedDurations = new Set([15, 30, 60])

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }))
app.use(express.json({ limit: '10kb' }))

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    ...(user.role === 'doctor' ? { specialty: user.specialty } : {}),
  }
}

function validEmail(email) {
  return typeof email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

function parseAppointmentDateTime(date, time) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null
  }
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null
  }
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const value = new Date(year, month - 1, day, hour, minute)
  if (
    value.getFullYear() !== year ||
    value.getMonth() !== month - 1 ||
    value.getDate() !== day
  ) {
    return null
  }
  return value
}

function timeToMinutes(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null
  }
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function validateAvailabilityRules(rules) {
  if (!Array.isArray(rules) || rules.length > 50) {
    return 'Availability must contain no more than 50 weekly rules.'
  }

  const ranges = Array.from({ length: 7 }, () => [])
  for (const rule of rules) {
    if (
      !rule ||
      !Array.isArray(rule.weekdays) ||
      rule.weekdays.length === 0 ||
      rule.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(rule.weekdays).size !== rule.weekdays.length
    ) {
      return 'Each availability rule must have valid weekdays selected.'
    }

    const start = timeToMinutes(rule.startTime)
    const end = timeToMinutes(rule.endTime)
    if (start === null || end === null || end <= start) {
      return 'Each availability rule must have a valid start and later end time.'
    }
    if (!allowedDurations.has(rule.durationMinutes)) {
      return 'Appointment duration must be 15, 30, or 60 minutes.'
    }
    if ((end - start) % rule.durationMinutes !== 0) {
      return 'Availability duration must divide evenly into appointment slots.'
    }

    for (const weekday of rule.weekdays) {
      if (ranges[weekday].some((range) => start < range.end && end > range.start)) {
        return 'Availability rules cannot overlap on the same weekday.'
      }
      ranges[weekday].push({ start, end })
    }
  }

  return null
}

function getLocalDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function generateSlotsForDate(date, rules, bookedAppointments, now = new Date()) {
  const weekday = new Date(`${date}T12:00:00`).getDay()
  const slots = []

  for (const rule of rules) {
    if (!rule.weekdays.includes(weekday)) continue
    const start = timeToMinutes(rule.startTime)
    const end = timeToMinutes(rule.endTime)
    for (let minute = start; minute + rule.durationMinutes <= end; minute += rule.durationMinutes) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
      const scheduledAt = parseAppointmentDateTime(date, time)
      const collidesWithBooking = bookedAppointments.some((appointment) => {
        const bookedStart = timeToMinutes(appointment.time)
        const bookedEnd = bookedStart + (appointment.durationMinutes || 30)
        return minute < bookedEnd && minute + rule.durationMinutes > bookedStart
      })
      if (scheduledAt > now && !collidesWithBooking) {
        slots.push({ time, durationMinutes: rule.durationMinutes })
      }
    }
  }

  return slots.sort((left, right) => left.time.localeCompare(right.time))
}

function requireRole(role) {
  return (req, res, next) => {
    const authorization = req.get('authorization') || ''
    const [scheme, token] = authorization.split(' ')
    const session = scheme === 'Bearer' ? sessions.get(token) : null

    if (!session || session.expiresAt <= Date.now()) {
      if (token) sessions.delete(token)
      return res.status(401).json({ message: 'Please log in to continue.' })
    }

    req.userId = session.userId
    if (session.role !== role) {
      return res.status(403).json({ message: `${role[0].toUpperCase()}${role.slice(1)} access is required.` })
    }
    next()
  }
}

const requirePatient = requireRole('patient')
const requireDoctor = requireRole('doctor')

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  })
})

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role, specialty } = req.body || {}
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      return res.status(400).json({ message: 'Enter a name between 2 and 80 characters.' })
    }
    if (!validEmail(normalizedEmail)) {
      return res.status(400).json({ message: 'Enter a valid email address.' })
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: 'Password must be between 8 and 128 characters.' })
    }
    if (!['patient', 'doctor'].includes(role)) {
      return res.status(400).json({ message: 'Choose a valid account type.' })
    }
    if (
      role === 'doctor' &&
      (typeof specialty !== 'string' || specialty.trim().length < 2 || specialty.trim().length > 100)
    ) {
      return res.status(400).json({ message: 'Enter a doctor specialty between 2 and 100 characters.' })
    }

    const existingUser = await User.findOne({ email: normalizedEmail }).select('_id')
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists.' })
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role,
      ...(role === 'doctor' ? { specialty: specialty.trim() } : {}),
    })
    return res.status(201).json({
      message: 'Registration successful. Please log in.',
      user: publicUser(user),
    })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' })
    }
    console.error('Registration error:', error.name)
    return res.status(500).json({ message: 'Registration failed. Please try again.' })
  }
})

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, role } = req.body || {}
    if (!validEmail(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Enter a valid email and password.' })
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password')
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password.' })
    }
    if (role && user.role !== role) {
      return res.status(403).json({ message: 'This account does not match the selected role.' })
    }

    const token = crypto.randomBytes(32).toString('hex')
    sessions.set(token, {
      userId: user._id.toString(),
      role: user.role,
      expiresAt: Date.now() + SESSION_TTL_MS,
    })
    return res.json({
      message: 'Login successful.',
      user: publicUser(user),
      token,
    })
  } catch (error) {
    console.error('Login error:', error.name)
    return res.status(500).json({ message: 'Login failed. Please try again.' })
  }
})

app.get('/api/doctors', async (req, res) => {
  try {
    const doctors = await User.find({ role: 'doctor' })
      .select('name specialty')
      .sort({ name: 1 })
      .lean()
    return res.json({
      doctors: doctors.map((doctor) => ({
        id: doctor._id.toString(),
        name: doctor.name,
        specialty: doctor.specialty,
      })),
    })
  } catch (error) {
    console.error('Doctor list retrieval error:', error.name)
    return res.status(500).json({ message: 'Could not load the doctor list.' })
  }
})

app.get('/api/doctors/:doctorId/availability', requirePatient, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.doctorId)) {
      return res.status(400).json({ message: 'Choose a valid doctor.' })
    }

    const doctor = await User.findOne({ _id: req.params.doctorId, role: 'doctor' })
      .select('_id')
      .lean()
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor was not found.' })
    }

    const availability = await Availability.findOne({ doctorId: doctor._id }).lean()
    if (!availability?.rules.length) {
      return res.json({ dates: [] })
    }

    const startDate = new Date()
    const start = getLocalDateString(startDate)
    const endDate = new Date(startDate)
    endDate.setDate(endDate.getDate() + 89)
    const end = getLocalDateString(endDate)
    const bookedAppointments = await Appointment.find({
      doctorId: doctor._id,
      date: { $gte: start, $lte: end },
      status: { $in: activeAppointmentStatuses },
    }).select('date time durationMinutes').lean()
    const bookedByDate = new Map()
    for (const appointment of bookedAppointments) {
      const times = bookedByDate.get(appointment.date) || []
      times.push(appointment)
      bookedByDate.set(appointment.date, times)
    }

    const dates = []
    for (let offset = 0; offset < 90; offset += 1) {
      const date = new Date(startDate)
      date.setDate(startDate.getDate() + offset)
      const dateString = getLocalDateString(date)
      const slots = generateSlotsForDate(dateString, availability.rules, bookedByDate.get(dateString) || [])
      if (slots.length) dates.push({ date: dateString, slots })
    }
    return res.json({ dates })
  } catch (error) {
    console.error('Doctor availability retrieval error:', error.name)
    return res.status(500).json({ message: 'Could not load this doctor’s available slots.' })
  }
})

app.get('/api/doctor/availability', requireDoctor, async (req, res) => {
  try {
    const availability = await Availability.findOne({ doctorId: req.userId }).lean()
    return res.json({ rules: availability?.rules || [] })
  } catch (error) {
    console.error('Doctor availability retrieval error:', error.name)
    return res.status(500).json({ message: 'Could not load your availability.' })
  }
})

app.put('/api/doctor/availability', requireDoctor, async (req, res) => {
  try {
    const { rules } = req.body || {}
    const validationMessage = validateAvailabilityRules(rules)
    if (validationMessage) {
      return res.status(400).json({ message: validationMessage })
    }

    const doctor = await User.findOne({ _id: req.userId, role: 'doctor' }).select('_id')
    if (!doctor) {
      return res.status(401).json({ message: 'Doctor account was not found. Please log in again.' })
    }

    let availability = await Availability.findOne({ doctorId: doctor._id })
    if (!availability) {
      availability = new Availability({ doctorId: doctor._id, rules })
    } else {
      availability.rules = rules
    }
    await availability.save()
    return res.json({ message: 'Availability saved successfully.', rules: availability.rules })
  } catch (error) {
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors || {})
        .map((item) => item.message)
      return res.status(400).json({
        message: validationErrors.join(' ') || 'Availability values are invalid.',
      })
    }
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Availability was updated at the same time in another session. Reload and try again.',
      })
    }
    console.error('Doctor availability update error:', {
      name: error.name,
      code: error.code,
      message: error.message,
    })
    return res.status(500).json({ message: 'Could not save your availability.' })
  }
})

app.delete('/api/doctor/availability', requireDoctor, async (req, res) => {
  try {
    const availability = await Availability.findOneAndDelete({ doctorId: req.userId })
    if (!availability) {
      return res.status(404).json({ message: 'No availability was found for your account.' })
    }
    return res.json({ message: 'Your availability was deleted successfully.' })
  } catch (error) {
    console.error('Doctor availability deletion error:', {
      name: error.name,
      code: error.code,
      message: error.message,
    })
    return res.status(500).json({ message: 'Could not delete your availability.' })
  }
})

app.get('/api/appointments', requirePatient, async (req, res) => {
  try {
    const appointments = await Appointment.find({ patient: req.userId })
      .sort({ date: 1, time: 1 })
      .lean()
    return res.json({ appointments })
  } catch (error) {
    console.error('Appointment retrieval error:', error.name)
    return res.status(500).json({ message: 'Could not load appointments.' })
  }
})

app.post('/api/appointments', requirePatient, async (req, res) => {
  try {
    const { doctorId, specialty, date, time } = req.body || {}
    if (!mongoose.isValidObjectId(doctorId) || typeof specialty !== 'string' || specialty.trim().length < 2 || specialty.trim().length > 100) {
      return res.status(400).json({ message: 'Choose a valid doctor with a listed specialty.' })
    }
    const doctor = await User.findOne({ _id: doctorId, role: 'doctor' })
      .select('name specialty')
      .lean()
    if (!doctor || !doctor.specialty || doctor.specialty !== specialty.trim()) {
      return res.status(400).json({ message: 'Choose a registered doctor with a matching specialty.' })
    }

    const appointmentDateTime = parseAppointmentDateTime(date, time)
    if (!appointmentDateTime) {
      return res.status(400).json({ message: 'Enter a valid appointment date and time.' })
    }
    if (appointmentDateTime <= new Date()) {
      return res.status(400).json({ message: 'Appointments must be scheduled in the future.' })
    }

    const availability = await Availability.findOne({ doctorId: doctor._id }).lean()
    const weekday = new Date(`${date}T12:00:00`).getDay()
    const matchingSlot = availability?.rules
      .filter((rule) => rule.weekdays.includes(weekday))
      .flatMap((rule) => generateSlotsForDate(date, [rule], [], new Date(0)))
      .find((slot) => slot.time === time)
    if (!matchingSlot) {
      return res.status(409).json({ message: 'That time is not in this doctor’s current availability.' })
    }

    const existingBookings = await Appointment.find({
      doctorId: doctor._id,
      date,
      status: { $in: activeAppointmentStatuses },
    }).select('time durationMinutes').lean()
    const requestedStart = timeToMinutes(time)
    const requestedEnd = requestedStart + matchingSlot.durationMinutes
    if (existingBookings.some((appointment) => {
      const existingStart = timeToMinutes(appointment.time)
      const existingEnd = existingStart + (appointment.durationMinutes || 30)
      return requestedStart < existingEnd && requestedEnd > existingStart
    })) {
      return res.status(409).json({ message: 'This doctor is already booked for that date and time.' })
    }

    const appointment = await Appointment.create({
      patient: req.userId,
      doctorId: doctor._id,
      doctor: doctor.name,
      specialty,
      date,
      time,
      durationMinutes: matchingSlot.durationMinutes,
      slotKey: `${doctor._id}:${date}:${time}`,
      status: 'upcoming',
    })
    return res.status(201).json({
      message: 'Appointment booked successfully.',
      appointment,
    })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This doctor is already booked for that date and time.' })
    }
    console.error('Appointment booking error:', error.name)
    return res.status(500).json({ message: 'Could not book the appointment.' })
  }
})

app.delete('/api/appointments/:id', requirePatient, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid appointment.' })
    }
    const appointment = await Appointment.findOneAndUpdate(
      {
        _id: req.params.id,
        patient: req.userId,
        status: { $in: ['pending', 'upcoming', 'confirmed'] },
      },
      { $set: { status: 'cancelled' }, $unset: { slotKey: 1 } },
      { new: true, runValidators: true },
    )
    if (!appointment) {
      return res.status(404).json({ message: 'Upcoming appointment was not found.' })
    }
    return res.json({ message: 'Appointment cancelled successfully.', appointment })
  } catch (error) {
    console.error('Appointment cancellation error:', error.name)
    return res.status(500).json({ message: 'Could not cancel the appointment.' })
  }
})

app.get('/api/doctor/appointments', requireDoctor, async (req, res) => {
  try {
    const doctor = await User.findById(req.userId).select('name').lean()
    if (!doctor) {
      return res.status(401).json({ message: 'Doctor account was not found. Please log in again.' })
    }

    const matchingDoctors = await User.find({
      role: 'doctor',
      name: { $regex: `^${doctor.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    }).select('_id').lean()

    if (matchingDoctors.length === 1) {
      await Appointment.updateMany(
        {
          doctorId: { $exists: false },
          doctor: {
            $regex: `^${doctor.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
            $options: 'i',
          },
        },
        { $set: { doctorId: doctor._id } },
      )
    }

    const appointments = await Appointment.find({ doctorId: req.userId })
      .populate('patient', 'name email')
      .sort({ date: 1, time: 1 })
      .lean()
    return res.json({ appointments })
  } catch (error) {
    console.error('Doctor appointment retrieval error:', error.name)
    return res.status(500).json({ message: 'Could not load your appointments.' })
  }
})

app.patch('/api/doctor/appointments/:id/status', requireDoctor, async (req, res) => {
  try {
    const { status } = req.body || {}
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid appointment.' })
    }
    if (!['confirmed', 'rejected', 'completed'].includes(status)) {
      return res.status(400).json({ message: 'Choose a valid appointment status.' })
    }

    const appointmentBeforeUpdate = await Appointment.findOne({
      _id: req.params.id,
      doctorId: req.userId,
    }).lean()
    if (!appointmentBeforeUpdate) {
      return res.status(404).json({ message: 'Appointment was not found.' })
    }

    const pendingStatuses = ['upcoming', 'pending']
    if (status === 'completed') {
      if (appointmentBeforeUpdate.status !== 'confirmed') {
        return res.status(409).json({ message: 'Only confirmed appointments can be completed.' })
      }
      const scheduledAt = parseAppointmentDateTime(
        appointmentBeforeUpdate.date,
        appointmentBeforeUpdate.time,
      )
      if (!scheduledAt) {
        return res.status(400).json({ message: 'Appointment has an invalid scheduled date or time.' })
      }
      if (scheduledAt > new Date()) {
        return res.status(409).json({ message: 'An appointment cannot be completed before its scheduled date and time.' })
      }
    } else if (!pendingStatuses.includes(appointmentBeforeUpdate.status)) {
      return res.status(409).json({ message: 'Only appointments awaiting review can be confirmed or rejected.' })
    }

    const appointment = await Appointment.findOneAndUpdate(
      {
        _id: req.params.id,
        doctorId: req.userId,
        status: appointmentBeforeUpdate.status,
      },
      {
        $set: { status },
        ...(status === 'rejected' || status === 'completed' ? { $unset: { slotKey: 1 } } : {}),
      },
      { new: true, runValidators: true },
    ).populate('patient', 'name email')
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment was not found or cannot be updated to that status.' })
    }
    return res.json({ message: `Appointment ${status}.`, appointment })
  } catch (error) {
    console.error('Doctor appointment update error:', error.name)
    return res.status(500).json({ message: 'Could not update the appointment.' })
  }
})

async function startServer() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured in backend/.env.')
  }
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
  const server = app.listen(PORT, () => {
    console.log(`MediCare API listening on port ${PORT}`)
  })
  server.on('error', (error) => {
    console.error(`Backend failed to listen on port ${PORT} (${error.code || error.name}).`)
    mongoose.disconnect()
      .catch((disconnectError) => {
        console.error(`MongoDB disconnect failed (${disconnectError.name}).`)
      })
      .finally(() => {
        process.exitCode = 1
      })
  })
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Backend startup failed (${error.name}). Check MONGODB_URI and Atlas network access.`)
    process.exitCode = 1
  })
}

module.exports = app
